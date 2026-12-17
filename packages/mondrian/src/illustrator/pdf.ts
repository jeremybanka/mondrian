// SPDX-License-Identifier: MPL-2.0
import { lineOffset, textAdvance } from "../text-layout.ts"
import { encodeWinAnsi, type PdfContent, type PdfFont } from "../content.ts"
import { createPdfDocument, rectangle } from "../document-builder.ts"
import type { PdfDocument } from "../objects.ts"
import type {
	ArtworkDocument,
	ArtworkItem,
	ArtworkTextStyle,
} from "./artwork.ts"
import { publicFace, type FontBindings } from "./fonts.ts"
import { lineSeparator, validateArtwork } from "./artwork.ts"

export interface ArtworkPdfOptions {
	/** Map PostScript names to public PDF substitutes. Editable exports retain the original names in Illustrator. Substitutes can change metrics and appearance. */
	readonly fonts?: FontBindings
}

type Frame = Extract<ArtworkItem, { kind: "pointText" | "areaText" }>
interface Segment {
	readonly style: ArtworkTextStyle
	readonly text: string
}

// Walk native UTF-16 offsets, including separators and marker-only runs.
// Strip break opportunities only after determining each run's source range.
function* referenceLines(item: Frame) {
	const lines = item.kind === "pointText" ? [item.text] : item.lines
	let offset = 0,
		runIndex = 0,
		runStart = 0
	for (const [i, line] of lines.entries()) {
		if (i && item.kind === "areaText")
			offset += lineSeparator(item.flow, lines[i - 1]!).length
		const parts: Segment[] = []
		const add = (style: ArtworkTextStyle, text: string) => {
			parts.push({
				style,
				text: item.kind === "areaText" ? text.replaceAll("\u200b", "") : text,
			})
		}
		if (!item.runs) add(item, line)
		else {
			let pos = 0
			while (pos < line.length) {
				while (runStart + item.runs[runIndex]!.length <= offset)
					runStart += item.runs[runIndex++]!.length
				const style = item.runs[runIndex]!
				const n = Math.min(line.length - pos, runStart + style.length - offset)
				add(style, line.slice(pos, pos + n))
				pos += n
				offset += n
			}
		}
		yield { index: i, parts }
	}
}

function referenceOffset(
	item: Frame,
	parts: readonly Segment[],
	fonts?: FontBindings,
) {
	if (item.kind !== "areaText" || !item.align || item.align === "left") return 0
	let advance = 0
	for (const { text, style } of parts)
		advance += textAdvance(
			encodeWinAnsi(text),
			publicFace(style.font, fonts),
			style.size,
			style.characterSpacing,
			style.wordSpacing,
			style.horizontalScale,
		)
	return lineOffset(item.width, item.align, advance)
}

/** Lower reference lines and vector geometry through Mondrian's semantic PDF builder. */
export function compileArtworkPdf(
	document: ArtworkDocument,
	options: ArtworkPdfOptions = {},
): PdfDocument {
	validateArtwork(document)
	const pdf = createPdfDocument({
		...(document.outputIntent ? { outputIntent: document.outputIntent } : {}),
		...(document.blendingSpace
			? { blendingSpace: document.blendingSpace }
			: {}),
	})
	const fonts = new Map<string, PdfFont>()
	function lower(item: ArtworkItem): PdfContent[] {
		if (item.kind === "image") {
			const source = item.source
			const image =
				source instanceof Uint8Array
					? pdf.jpeg(source)
					: "sourceProfile" in source
						? pdf.rgbImage(source)
						: pdf.image(source)
			return [
				pdf.transform(item.matrix, [
					pdf.placeImage({ image, at: [0, 0], width: 1, height: 1 }),
				]),
			]
		}
		if (item.kind === "group") {
			const children = item.items.flatMap(lower)
			if (!item.clip || !children.length) return children
			// A Form clips in local coordinates. Undo its matrix on the
			// children, whose positions already include the source transform.
			const [a, b, c, d, e, f] = item.clip
			const det = a * d - b * c
			const local = pdf.transform(
				[
					d / det,
					-b / det,
					-c / det,
					a / det,
					(c * f - d * e) / det,
					(b * e - a * f) / det,
				],
				children,
			)
			return [
				pdf.form({
					bbox: rectangle(0, 0, 1, 1),
					matrix: item.clip,
					content: [local],
				}),
			]
		}
		if (item.kind === "pointText" || item.kind === "areaText") {
			const content = pdf.text((t) => {
				let overprinting = false
				const apply = (style: ArtworkTextStyle) => {
					// The PDF graphics state survives changes of font and color within BT.
					if (style.paintState || overprinting)
						t.paintState(
							style.paintState ?? {
								fillOverprint: false,
								strokeOverprint: false,
								overprintMode: 1,
							},
						)
					overprinting = !!(
						style.paintState?.fillOverprint || style.paintState?.strokeOverprint
					)
					const face = publicFace(style.font, options.fonts)
					let font = fonts.get(face)
					if (!font) {
						font = pdf.standardFont(face)
						fonts.set(face, font)
					}
					t.font(font, style.size).fillColor(style.fill)
					if (style.strokeColor) {
						t.strokeColor(style.strokeColor).lineWidth(style.strokeWidth ?? 1)
						if (item.runs || style.strokeCap)
							t.lineCap(style.strokeCap ?? "butt")
					}
					if (item.runs || style.characterSpacing)
						t.characterSpacing(style.characterSpacing ?? 0)
					if (item.runs || style.wordSpacing)
						t.wordSpacing(style.wordSpacing ?? 0)
					if (item.runs || style.rise) t.rise(style.rise ?? 0)
					if (item.runs || style.horizontalScale)
						t.horizontalScale(style.horizontalScale ?? 100)
					if (item.runs || style.renderingMode)
						t.renderingMode(style.renderingMode ?? 0)
				}
				let active: ArtworkTextStyle = item.runs?.[0] ?? item
				apply(active)
				if (item.transform) t.setTextMatrix(...item.transform, ...item.at)
				else t.moveText(...item.at)
				if (item.kind === "areaText") t.leading(item.leading)
				let previousOffset = 0
				for (const { index, parts } of referenceLines(item)) {
					if (index) t.nextLine()
					const x = referenceOffset(item, parts, options.fonts)
					if (x !== previousOffset) t.moveText(x - previousOffset, 0)
					previousOffset = x
					for (const { text, style } of parts) {
						if (active !== style) {
							apply(style)
							active = style
						}
						t.show(text)
					}
				}
			})
			// Callback layout survives ET in the semantic PDF builder. Scope
			// non-default spacing so the next independent label starts clean.
			return item.runs ||
				item.characterSpacing ||
				item.wordSpacing ||
				item.horizontalScale ||
				item.rise
				? [pdf.group({ content: [content] })]
				: [content]
		}
		return [item.kind === "rectangle" ? pdf.rectangle(item) : pdf.path(item)]
	}
	const layers = document.layers.map((layer) => ({
		layer,
		group: pdf.optionalContentGroup({ name: layer.name }),
	}))
	pdf.setOptionalContentConfiguration({
		baseState: "ON",
		off: layers
			.filter(({ layer }) => layer.visible === false)
			.map(({ group }) => group),
		order: layers.map(({ group }) => group).reverse(),
	})
	const pages = document.artboards.map((board, index) =>
		pdf.page({
			mediaBox: rectangle(0, 0, board.width, board.height),
			content: layers.flatMap(({ layer, group }) => {
				const items = layer.items.filter(
					(item) => (item.artboard ?? 0) === index,
				)
				return items.length
					? [pdf.optionalContent(group, items.flatMap(lower))]
					: []
			}),
		}),
	)
	pdf.setPages(pages[0]!, ...pages.slice(1))
	return pdf.compile()
}
