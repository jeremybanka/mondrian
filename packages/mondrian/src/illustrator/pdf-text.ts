// SPDX-License-Identifier: MPL-2.0
import type {
	ArtworkDocument,
	ArtworkItem,
	ArtworkPoint,
	ArtworkTextRun,
	ArtworkTextStyle,
} from "./artwork.ts"
import type { PdfColor, PdfPaintState } from "../color.ts"
import { concat, identity, type Matrix } from "./pdf-path.ts"

export interface PdfArtworkText {
	/** Zero-based artboard index. */
	readonly artboard: number
	readonly at: ArtworkPoint
	readonly font: string
	readonly size: number
	readonly fill: PdfColor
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

type MutableStyle = {
	-readonly [K in keyof ArtworkTextStyle]: ArtworkTextStyle[K]
}
export interface TextState extends Pick<
	MutableStyle,
	| "characterSpacing"
	| "wordSpacing"
	| "rise"
	| "horizontalScale"
	| "renderingMode"
> {
	font?: string
	size: number
	leading: number
	fill: PdfColor
	stroke: PdfColor
	paintState?: PdfPaintState
	width: number
	cap: string
	join: number
	miter: number
	dashed: boolean
	matrix: Matrix
}

interface Line {
	style: ArtworkTextStyle
	runs: ArtworkTextRun[]
	transform: readonly [number, number, number, number]
	font: string
	size: number
	at: ArtworkPoint
	fill: PdfColor
	text: string
	advance: number
	leading: number
}

// Keep separate spot runs even when the CMYK alternates happen to match.
function sameFill(a: PdfColor, b: PdfColor) {
	return (
		a === b ||
		(a.space !== "Separation" &&
			b.space !== "Separation" &&
			a.space === b.space &&
			a.components.every((v, i) => v === b.components[i]))
	)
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
		const scale = Math.sqrt(Math.abs(a * d - b * c))
		if (!scale) throw new TypeError("Singular text transform")
		const transform = [a / scale, b / scale, c / scale, d / scale] as const
		const last = this.lines.at(-1)
		const size = state.size * scale
		const stroked = state.renderingMode === 1 || state.renderingMode === 2
		if (
			stroked &&
			(state.width !== 1 ||
				state.cap !== "butt" ||
				state.join !== 0 ||
				state.miter !== 10 ||
				state.dashed ||
				this.matrix[0] !== 1 ||
				this.matrix[1] !== 0 ||
				this.matrix[2] !== 0 ||
				this.matrix[3] !== 1 ||
				scale !== 1 ||
				(state.horizontalScale && state.horizontalScale !== 100))
		)
			throw new TypeError("Unsupported transformed or non-default text stroke")
		if (stroked && state.stroke.space === "Separation")
			throw new TypeError("Unsupported spot stroke on live text")
		const style: ArtworkTextStyle = {
			font: state.font,
			size,
			fill: state.fill,
			...(state.paintState?.fillOverprint ||
			(stroked && state.paintState?.strokeOverprint)
				? { paintState: state.paintState }
				: {}),
			...(state.characterSpacing
				? { characterSpacing: state.characterSpacing * scale }
				: {}),
			...(state.wordSpacing ? { wordSpacing: state.wordSpacing * scale } : {}),
			...(state.rise ? { rise: state.rise * scale } : {}),
			...(state.horizontalScale !== undefined && state.horizontalScale !== 100
				? { horizontalScale: state.horizontalScale }
				: {}),
			...(state.renderingMode ? { renderingMode: state.renderingMode } : {}),
			...(stroked && state.stroke.space !== "Separation"
				? { strokeColor: state.stroke }
				: {}),
		}
		const text = winAnsi.decode(bytes)
		if (
			this.editing &&
			bytes.some((b) => b < 32 || [127, 129, 141, 143, 144, 157].includes(b))
		)
			throw new TypeError("Unsupported WinAnsi control or undefined character")
		const run = { ...style, length: text.length }
		if (last && !this.positioned) {
			if (text.length) last.runs.push(run)
			last.text += text
			return
		}
		const leading = state.leading * scale
		const join =
			this.next &&
			last &&
			leading > 0 &&
			transform.every((v, i) => v === last.transform[i]) &&
			Math.abs(last.at[0] - x - leading * transform[2]) < 1e-7 &&
			Math.abs(last.at[1] - y - leading * transform[3]) < 1e-7
		this.lines.push({
			style,
			transform,
			runs: text.length ? [run] : [],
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
				if (frame?.flow !== "fixed" && lines.some((line) => !line.trim()))
					throw new TypeError("Editable text cannot preserve blank lines")
			}
			function appearance(part: Line[]) {
				const start = part[0]!
				const runs = part.flatMap((line, i) =>
					(line.runs.length ? line.runs : [{ ...line.style, length: 0 }]).map(
						(run, j) => ({
							...run,
							length:
								run.length +
								Number(
									i < part.length - 1 &&
										j === Math.max(0, line.runs.length - 1),
								),
						}),
					),
				)
				if (runs.at(-1)?.length === 0) runs.pop()
				const { transform, style } = start
				const mixed = runs.some(
					(run) =>
						run.font !== style.font ||
						run.size !== style.size ||
						!sameFill(run.fill, style.fill) ||
						run.paintState !== style.paintState ||
						run.strokeColor !== style.strokeColor ||
						run.renderingMode !== style.renderingMode ||
						run.horizontalScale !== style.horizontalScale ||
						run.rise !== style.rise ||
						run.wordSpacing !== style.wordSpacing ||
						run.characterSpacing !== style.characterSpacing,
				)
				return {
					...style,
					...(mixed ? { runs } : {}),
					...(transform.some((v, i) => v !== identity[i]) ? { transform } : {}),
				}
			}
			if (frame) {
				emit({
					...frame,
					kind: "areaText",
					at,
					...appearance(group),
					lines,
					leading,
				})
			} else {
				for (const line of group)
					if (line.text)
						emit({
							kind: "pointText",
							at: line.at,
							...appearance([line]),
							text: line.text,
						})
			}
		}
	}
}
