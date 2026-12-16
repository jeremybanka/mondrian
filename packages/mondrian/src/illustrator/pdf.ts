// SPDX-License-Identifier: MPL-2.0
import type {
	PdfContent,
	PdfFont,
	PdfGraphicsBuilder,
	StandardFontName,
} from "../content.ts"
import { createPdfDocument, rectangle } from "../document-builder.ts"
import type { PdfDocument } from "../objects.ts"
import type { ArtworkAnchor, ArtworkDocument, ArtworkItem } from "./artwork.ts"
import { validateArtwork } from "./artwork.ts"

export interface ArtworkPdfOptions {
	/** Map Illustrator PostScript names to PDF faces. Standard PDF names work directly. */
	readonly fonts?: Readonly<
		Record<string, Exclude<StandardFontName, "Symbol" | "ZapfDingbats">>
	>
}

function segment(
	g: PdfGraphicsBuilder,
	from: ArtworkAnchor,
	to: ArtworkAnchor,
) {
	if (from.outgoing || to.incoming) {
		g.curveTo(
			...(from.outgoing ?? from.at),
			...(to.incoming ?? to.at),
			...to.at,
		)
	} else g.lineTo(...to.at)
}

/** Lower reference lines and vector geometry through Mondrian's semantic PDF builder. */
export function compileArtworkPdf(
	document: ArtworkDocument,
	options: ArtworkPdfOptions = {},
): PdfDocument {
	validateArtwork(document)
	const pdf = createPdfDocument()
	const fonts = new Map<string, PdfFont>()
	function lower(item: ArtworkItem): PdfContent[] {
		if (item.kind === "group") return item.items.flatMap(lower)
		if (item.kind === "pointText" || item.kind === "areaText") {
			const face =
				options.fonts && Object.hasOwn(options.fonts, item.font)
					? options.fonts[item.font]!
					: item.font
			let font = fonts.get(face)
			if (!font) {
				font = pdf.standardFont(face as StandardFontName)
				fonts.set(face, font)
			}
			return [
				pdf.text((t) => {
					t.font(font, item.size)
						.fillColor(item.fill)
						.moveText(...item.at)
					if (item.kind === "pointText") t.show(item.text)
					else {
						t.leading(item.leading)
						item.lines.forEach((line, i) => {
							if (i) t.nextLine()
							t.show(line)
						})
					}
				}),
			]
		}
		return [
			pdf.graphics((g) => {
				if (item.fill) g.fillColor(item.fill)
				if (item.stroke)
					g.strokeColor(item.stroke.color)
						.lineWidth(item.stroke.width)
						.lineCap(item.stroke.cap ?? "butt")
				if (item.kind === "rectangle")
					g.rectangle(...item.at, item.width, item.height)
				else {
					for (const contour of [item, ...(item.subpaths ?? [])]) {
						const points = contour.points
						const first = points[0]!,
							last = points[points.length - 1]!
						g.moveTo(...first.at)
						for (let i = 1; i < points.length; i++)
							segment(g, points[i - 1]!, points[i]!)
						if (contour.closed) {
							if (last.outgoing || first.incoming) segment(g, last, first)
							g.closePath()
						}
					}
				}
				const rule = item.kind === "path" ? item.fillRule : undefined
				if (item.fill && item.stroke) g.fillAndStroke(rule)
				else if (item.fill) g.fill(rule)
				else g.stroke()
			}),
		]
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
