// SPDX-License-Identifier: MPL-2.0
import type { ArtworkDocument, ArtworkItem, ArtworkPoint } from "./artwork.ts"
import type { PdfRgbColor } from "../color.ts"
import { concat, identity, type Matrix } from "./pdf-path.ts"

export interface PdfArtworkText {
	/** Zero-based artboard index. */
	readonly artboard: number
	readonly at: ArtworkPoint
	readonly font: string
	readonly size: number
	readonly fill: PdfRgbColor
	readonly lines: readonly string[]
	readonly leading: number
}

export interface PdfArtworkOptions {
	/** PDF BaseFont to Illustrator PostScript name. Helvetica defaults to ArialMT. */
	readonly fonts?: Readonly<Record<string, string>>
	/** Supply frame geometry that PDF text operators do not record. Return null for independent labels. */
	readonly areaText?: (
		text: PdfArtworkText,
	) => Pick<
		Extract<ArtworkItem, { kind: "areaText" }>,
		"width" | "height" | "firstBaseline" | "flow"
	> | null
}

export interface TextState {
	font?: string
	size: number
	leading: number
	fill: PdfRgbColor
	matrix: Matrix
}

interface Line {
	font: string
	size: number
	at: ArtworkPoint
	fill: PdfRgbColor
	text: string
	advance: number
	leading: number
}

const winAnsi = new TextDecoder("windows-1252")

// A BT/ET object may contain unrelated point labels. Only explicit line
// advances with matching style and spacing can share a frame.
export class PdfText {
	private readonly editing: boolean

	constructor(editing: boolean) {
		this.editing = editing
	}

	private matrix: Matrix = identity
	private lines: Line[] = []
	private positioned = true
	private next = false

	position(matrix: Matrix) {
		this.matrix = matrix
		this.positioned = true
		this.next = false
	}

	move(x: number, y: number, advance = false) {
		this.position(concat(this.matrix, [1, 0, 0, 1, x, y]))
		this.next = advance
	}

	show(bytes: Uint8Array, state: TextState) {
		if (!state.font) throw new TypeError("Text has no font")
		const [a, b, c, d, x, y] = concat(state.matrix, this.matrix)
		if (a <= 0 || b !== 0 || c !== 0 || a !== d)
			throw new TypeError(
				"Rotated, reflected or nonuniform text cannot be represented",
			)
		const last = this.lines.at(-1)
		const size = state.size * a
		const text = winAnsi.decode(bytes)
		if (
			this.editing &&
			bytes.some((b) => b < 32 || [127, 129, 141, 143, 144, 157].includes(b))
		)
			throw new TypeError("Unsupported WinAnsi control or undefined character")
		const same =
			last &&
			last.font === state.font &&
			last.size === size &&
			last.fill.components.every((n, i) => n === state.fill.components[i])
		if (last && !this.positioned) {
			if (!same)
				throw new TypeError("Mixed text runs require an explicit position")
			last.text += text
			return
		}
		const leading = state.leading * a
		const join =
			this.next &&
			same &&
			last &&
			leading > 0 &&
			last.at[0] === x &&
			Math.abs(last.at[1] - y - leading) < 1e-7
		this.lines.push({
			font: state.font,
			size,
			at: [x, y],
			fill: state.fill,
			text,
			leading,
			advance: join ? leading : 0,
		})
		this.positioned = false
		this.next = false
	}

	finish(
		board: ArtworkDocument["artboards"][number],
		artboard: number,
		options: PdfArtworkOptions,
		emit: (item: ArtworkItem) => void,
	) {
		for (let i = 0; i < this.lines.length;) {
			const first = this.lines[i]!
			const { at, font, size, fill } = first
			let end = i + 1
			const advance = this.lines[end]?.advance ?? 0
			while (advance > 0 && this.lines[end]?.advance === advance) end++
			const leading =
				advance || (first.leading > 0 ? first.leading : size * 1.2)
			const group = this.lines.slice(i, end)
			const lines = group.map((line) => line.text)
			i = end
			const frame = options.areaText
				? options.areaText({ artboard, at, font, size, fill, lines, leading })
				: lines.length > 1
					? {
							width: board.width - at[0],
							height: size * 1.25 + (lines.length - 1) * leading,
							firstBaseline: size,
							flow: "reflow" as const,
						}
					: null
			if (this.editing) {
				if (frame === undefined)
					throw new TypeError("areaText must return a frame or null")
				if (lines.some((line) => !line.trim()))
					throw new TypeError("Editable text cannot preserve blank lines")
			}
			if (frame) {
				emit({
					...frame,
					kind: "areaText",
					at,
					font,
					size,
					fill,
					lines,
					leading,
				})
			} else {
				for (const line of group)
					if (line.text)
						emit({
							kind: "pointText",
							at: line.at,
							font,
							size,
							fill,
							text: line.text,
						})
			}
		}
	}
}
