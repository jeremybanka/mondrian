// SPDX-License-Identifier: MPL-2.0
import { expect, it } from "vite-plus/test"
import {
	createPdfDocument,
	parsePdf,
	rectangle,
	rgb,
	serializePdf,
	type PdfPathGeometry,
	type PdfContour,
} from "mondrian.pdf"
import {
	artworkFromPdf,
	compileArtworkPdf,
	compileIllustratorPdfAsync,
	serializeIllustratorScript,
	withIllustratorEditing,
	type ArtworkClip,
	type ArtworkDocument,
} from "mondrian.pdf/illustrator"
import { renderPdf } from "mondrian.pdf/testing"

const outer: PdfContour = {
	closed: true,
	points: [
		{ at: [20, 20] },
		{ at: [140, 20] },
		{ at: [140, 100] },
		{ at: [20, 100] },
	],
}
const inner: PdfContour = {
	closed: true,
	points: [
		{ at: [60, 40] },
		{ at: [100, 40] },
		{ at: [100, 80] },
		{ at: [60, 80] },
	],
}
const blue = rgb(0, 119 / 255, 0.8)
function art(clip: ArtworkClip): ArtworkDocument {
	return {
		artboards: [{ name: "Page", width: 160, height: 120 }],
		layers: [
			{
				name: "Masks",
				items: [
					{
						kind: "group",
						clip,
						items: [
							{
								kind: "rectangle",
								at: [0, 0],
								width: 160,
								height: 120,
								fill: blue,
							},
						],
					},
				],
			},
		],
	}
}

it("distinguishes even-odd, nonzero and reversed winding without cutting the child rectangle", async () => {
	for (const [rule, reverse, hole] of [
		["evenodd", false, true],
		["nonzero", false, false],
		["nonzero", true, true],
	] as const) {
		const clip = {
			...outer,
			subpaths: [
				{
					...inner,
					points: reverse ? [...inner.points].reverse() : inner.points,
				},
			],
			fillRule: rule,
		}
		const editable = await compileIllustratorPdfAsync(art(clip))
		const bytes = serializePdf(editable)
		const {
			pages: [page],
		} = await renderPdf(bytes, { resolution: 72 })
		const color = (x: number) =>
			Array.from(page!.pixels.slice(4 * (60 * 160 + x), 4 * (60 * 160 + x + 1)))
		expect(color(10)).toEqual([255, 255, 255, 255])
		expect(color(25)).toEqual([0, 119, 204, 255])
		expect(color(80)).toEqual(hole ? color(10) : color(25))
		const parsed = artworkFromPdf(
			parsePdf(serializePdf(compileArtworkPdf(art(clip)))),
		)
		expect(parsed.layers[0]!.items).toMatchObject([
			{
				kind: "group",
				clip: { points: outer.points, subpaths: clip.subpaths },
				items: [{ kind: "rectangle", at: [0, 0], width: 160, height: 120 }],
			},
		])
	}
})

it("snapshots a two-anchor cubic with a closing curve and transforms the mask with its children", async () => {
	const pdf = createPdfDocument()
	const start: [number, number] = [0, 20],
		control: [number, number] = [5, 0]
	const mask: PdfPathGeometry = {
		closed: true,
		points: [
			{ at: start, incoming: control, outgoing: [5, 40] },
			{ at: [40, 20], incoming: [35, 40], outgoing: [35, 0] },
		],
	}
	const shape = pdf.rectangle({
		at: [-5, -5],
		width: 50,
		height: 50,
		fill: blue,
	})
	const clipped = pdf.group({ clip: mask, content: [shape, shape] })
	start[0] = control[0] = 999
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 160, 120),
			content: [
				pdf.transform({ translate: [100, 20], rotate: 90 }, [clipped]),
				shape,
			],
		}),
	)
	const bytes = serializePdf(await withIllustratorEditing(pdf))
	expect(Buffer.from(bytes).toString("latin1")).toContain(
		"0 20 m\n5 40 35 40 40 20 c\n35 0 5 0 0 20 c\nh\nW n\n",
	)
	for (const source of [pdf, parsePdf(pdf.serialize())]) {
		const [group, sibling] = artworkFromPdf(source).layers[0]!.items
		expect(group).toMatchObject({
			kind: "group",
			clip: {
				closed: true,
				points: [
					{ at: [80, 20], incoming: [100, 25], outgoing: [60, 25] },
					{ at: [80, 60], incoming: [60, 55], outgoing: [100, 55] },
				],
			},
			items: [{ at: [55, 15] }, { at: [55, 15] }],
		})
		expect(sibling).toMatchObject({ kind: "rectangle", at: [-5, -5] })
	}
})

it("rejects open contours, invalid handles and unknown rules across all clipping entry points", async () => {
	for (const [clip, error] of [
		[{ ...outer, closed: false }, /closed clipping/u],
		[{ ...outer, subpaths: [{ ...inner, closed: false }] }, /closed clipping/u],
		[{ ...outer, points: [] }, /anchors/u],
		[
			{
				...outer,
				points: [{ at: [0, 0], incoming: [Infinity, 2] }, { at: [1, 1] }],
			},
			/finite/u,
		],
		[{ ...outer, fillRule: "winding" as "nonzero" }, /clipping rule/u],
	] as const) {
		expect(() => createPdfDocument().group({ clip, content: [] })).toThrow(
			error,
		)
		expect(() => compileArtworkPdf(art(clip))).toThrow(error)
		expect(() => serializeIllustratorScript(art(clip))).toThrow(error)
		await expect(compileIllustratorPdfAsync(art(clip))).rejects.toThrow(error)
	}
	expect(() => compileArtworkPdf(art([1, 2, 2, 4, 0, 0]))).toThrow(
		/invertible clipping rectangle/u,
	)
})
