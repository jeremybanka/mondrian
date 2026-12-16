// SPDX-License-Identifier: MPL-2.0
import type { PdfContent, PdfFont, StandardFontName } from "../content.ts"
import { createPdfDocument, rectangle } from "../document-builder.ts"
import type { PdfDocument } from "../objects.ts"
import type {
	ArtworkDocument,
	ArtworkItem,
	ArtworkTextStyle,
} from "./artwork.ts"
import { validateArtwork } from "./artwork.ts"

export interface ArtworkPdfOptions {
	/** Map Illustrator PostScript names to PDF faces. Standard PDF names work directly. */
	readonly fonts?: Readonly<
		Record<string, Exclude<StandardFontName, "Symbol" | "ZapfDingbats">>
	>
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
					const face =
						options.fonts && Object.hasOwn(options.fonts, style.font)
							? options.fonts[style.font]!
							: style.font
					let font = fonts.get(face)
					if (!font) {
						font = pdf.standardFont(face as StandardFontName)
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
				apply(item.runs?.[0] ?? item)
				if (item.transform) t.setTextMatrix(...item.transform, ...item.at)
				else t.moveText(...item.at)
				if (item.kind === "areaText") t.leading(item.leading)
				const lines = item.kind === "pointText" ? [item.text] : item.lines
				let offset = 0,
					runIndex = 0,
					runStart = 0
				for (const [i, line] of lines.entries()) {
					if (i) {
						t.nextLine()
						offset++
					}
					if (!item.runs) {
						t.show(line)
						continue
					}
					let pos = 0
					while (pos < line.length) {
						while (runStart + item.runs[runIndex]!.length <= offset) {
							runStart += item.runs[runIndex++]!.length
							apply(item.runs[runIndex]!)
						}
						const n = Math.min(
							line.length - pos,
							runStart + item.runs[runIndex]!.length - offset,
						)
						t.show(line.slice(pos, pos + n))
						pos += n
						offset += n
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
