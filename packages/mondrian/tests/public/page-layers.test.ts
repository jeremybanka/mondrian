import { expect, it } from "vite-plus/test"
import {
	createPdfDocument,
	parsePdf,
	rectangle,
	rgb,
	selectPdfOptionalContent,
	serializePdf,
	validatePdf,
	type PdfPageLayer,
} from "mondrian.pdf"
import { artworkFromPdf, compileIllustratorPdf } from "mondrian.pdf/illustrator"
import { renderPdf } from "mondrian.pdf/testing"

const mediaBox = rectangle(0, 0, 80, 60)

it("derives the same marked content, resources and panel configuration as the explicit API", () => {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Helvetica")
	const paper = pdf.graphics((g) =>
		g.rgbFill(0, 0.2, 0.4).rectangle(0, 0, 80, 60).fill(),
	)
	const label = pdf.text((t) =>
		t.font(font, 10).grayFill(1).moveText(5, 5).show("Hello"),
	)
	const layers: readonly PdfPageLayer[] = [
		{ name: "Paper", content: [paper] },
		{ name: "Typography", visible: false, content: [label] },
	]
	pdf.setPages(pdf.page({ mediaBox, layers }))
	const bytes = pdf.serialize()
	expect(pdf.serialize()).toEqual(bytes)
	const document = parsePdf(bytes)
	expect(validatePdf(document)).toEqual([])
	expect(artworkFromPdf(document).layers).toMatchObject([
		{
			name: "Paper",
			visible: true,
			items: [{ kind: "rectangle", fill: rgb(0, 0.2, 0.4) }],
		},
		{
			name: "Typography",
			visible: false,
			items: [{ kind: "pointText", text: "Hello" }],
		},
	])
	const background = pdf.optionalContentGroup({ name: "Paper" })
	const type = pdf.optionalContentGroup({ name: "Typography" })
	pdf.setOptionalContentConfiguration({
		baseState: "ON",
		off: [type],
		order: [type, background],
	})
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [
				pdf.optionalContent(background, [paper]),
				pdf.optionalContent(type, [label]),
			],
		}),
	)
	expect(pdf.serialize()).toEqual(bytes)
})

it("keeps ordinary page content behind the layers and hides only the requested paint", async () => {
	const pdf = createPdfDocument()
	const block = (r: number, g: number, b: number, width: number) =>
		pdf.graphics((path) =>
			path.rgbFill(r, g, b).rectangle(0, 0, width, 60).fill(),
		)
	const page = pdf.page({
		mediaBox,
		content: [block(0, 0, 1, 80)],
		layers: [
			{ name: "Green", content: [block(0, 1, 0, 60)] },
			{ name: "Red", visible: false, content: [block(1, 0, 0, 30)] },
		],
	})
	pdf.setPages(page)
	const bytes = pdf.serialize()
	const source = parsePdf(bytes)
	const samples = async (data: Uint8Array) => {
		const image = (await renderPdf(data, { resolution: 72 })).pages[0]!
		return [10, 40, 70].map((x) =>
			Array.from(
				image.pixels.slice(
					4 * (x + image.width * 30),
					4 * (x + image.width * 30) + 3,
				),
			),
		)
	}
	const blue = [0, 0, 255],
		green = [0, 255, 0],
		red = [255, 0, 0]
	expect(await samples(bytes)).toEqual([green, green, blue])
	expect(
		await samples(
			serializePdf(selectPdfOptionalContent(source, { baseState: "ON" })),
		),
	).toEqual([red, green, blue])
	expect(
		await samples(
			serializePdf(selectPdfOptionalContent(source, { baseState: "OFF" })),
		),
	).toEqual([blue, blue, blue])
})

it("merges partial layer stacks across a nested page tree and keeps empty layers in place", () => {
	const pdf = createPdfDocument()
	const shape = pdf.graphics((g) => g.rectangle(1, 2, 3, 4).fill())
	const front = pdf.page({
		mediaBox,
		layers: [
			{ name: "Paper", content: [shape] },
			{ name: "Type", content: [shape] },
		],
	})
	const back = pdf.page({
		mediaBox,
		layers: [
			{ name: "Paper", content: [shape] },
			{ name: "Art", content: [shape] },
			{ name: "Notes", content: [] },
			{ name: "Type", visible: false, content: [shape] },
		],
	})
	pdf.setPages(front, pdf.pages(back))
	const doc = parsePdf(pdf.serialize())
	expect(
		artworkFromPdf(doc).layers.map((l) => [
			l.name,
			l.visible,
			l.items.map((i) => i.artboard),
		]),
	).toEqual([
		["Paper", true, [0, 1]],
		["Art", true, [1]],
		["Notes", true, []],
		["Type", false, [0, 1]],
	])
	expect(Buffer.from(pdf.serialize()).toString("latin1")).toMatch(
		/\/OCGs \[(\d+ 0 R) (\d+ 0 R) (\d+ 0 R) (\d+ 0 R)\].*\/OFF \[\4\] \/Order \[\4 \3 \2 \1\]/u,
	)
	pdf.setPages(front)
	const art = artworkFromPdf(pdf)
	expect(art.layers.map((l) => [l.name, l.visible])).toEqual([
		["Paper", true],
		["Type", true],
	])
	expect(validatePdf(compileIllustratorPdf(art))).toEqual([])
})

it("keeps explicit groups and declared layers independent with an OFF base state", () => {
	const pdf = createPdfDocument()
	const group = pdf.optionalContentGroup({ name: "Manual" })
	pdf.setOptionalContentConfiguration({
		baseState: "OFF",
		on: [group],
		order: [group],
	})
	const content = [pdf.graphics((g) => g.rectangle(0, 0, 25, 25).fill())]
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [pdf.optionalContent(group, content)],
			layers: [
				{ name: "Base", content },
				{ name: "Notes", visible: false, content },
			],
		}),
	)
	const doc = pdf.compile()
	expect(artworkFromPdf(doc).layers.map((l) => [l.name, l.visible])).toEqual([
		["Manual", true],
		["Base", true],
		["Notes", false],
	])
	expect(Buffer.from(serializePdf(doc)).toString("latin1")).toMatch(
		/\/OCGs \[(\d+ 0 R) (\d+ 0 R) (\d+ 0 R)\].*\/ON \[\1 \2\] \/OFF \[\] \/Order \[\3 \2 \1\]/u,
	)
	expect(
		validatePdf(
			selectPdfOptionalContent(doc, { baseState: "ON", off: [group] }),
		),
	).toEqual([])
})

it("snapshots page layers and plans only attached pages at each compilation", () => {
	const pdf = createPdfDocument()
	const content = [pdf.graphics((g) => g.rectangle(0, 0, 10, 10).fill())]
	const layer = { name: "Original", visible: true, content }
	const layers = [layer]
	const page = pdf.page({ mediaBox, layers })
	layer.name = "Changed"
	layer.visible = false
	content.length = 0
	layers.length = 0
	const empty = pdf.page({ mediaBox, layers })
	pdf.setPages(empty)
	expect(Buffer.from(pdf.serialize()).toString("latin1")).not.toContain(
		"/OCProperties",
	)
	pdf.setPages(page)
	expect(artworkFromPdf(pdf).layers).toMatchObject([
		{ name: "Original", visible: true, items: [{ kind: "rectangle" }] },
	])
})

it("rejects contradictory cross-page declarations without poisoning subsequent compiles", () => {
	const pdf = createPdfDocument()
	const a = { name: "A", visible: false, content: [] },
		b = { name: "B", content: [] }
	const first = pdf.page({ mediaBox, layers: [a, b] })
	pdf.setPages(first, pdf.page({ mediaBox, layers: [{ ...a, visible: true }] }))
	expect(() => pdf.compile()).toThrow(/visibility.*A/u)
	pdf.setPages(first, pdf.page({ mediaBox, layers: [b, a] }))
	expect(() => pdf.compile()).toThrow(/paint order/u)
	pdf.setPages(first, pdf.page({ mediaBox, layers: [a] }))
	expect(validatePdf(pdf.compile())).toEqual([])
})

it("validates layer declarations and content ownership at page creation", () => {
	const pdf = createPdfDocument()
	const valid = { name: "Art", content: [] }
	for (const [layers, reason] of [
		[null, /layers must be an array/u],
		[[{ ...valid, name: " " }], /nonempty name/u],
		[[valid, valid], /Duplicate layer/u],
		[[{ ...valid, visible: 0 }], /boolean visibility/u],
		[[{ name: "Art" }], /content array/u],
		[
			[
				{
					...valid,
					content: [
						createPdfDocument().graphics((g) => g.rectangle(0, 0, 5, 5).fill()),
					],
				},
			],
			/another document/u,
		],
	] as const) {
		expect(() =>
			pdf.page({ mediaBox, layers: layers as readonly PdfPageLayer[] }),
		).toThrow(reason)
	}
	expect(() =>
		createPdfDocument({ version: "1.4" }).page({ mediaBox, layers: [valid] }),
	).toThrow(/1\.5/u)
	const modern = createPdfDocument({ version: "2.0" })
	const text = modern.text((t) =>
		t.font(modern.standardFont("Helvetica"), 12).show("Test"),
	)
	modern.setPages(
		modern.page({ mediaBox, layers: [{ name: "Text", content: [text] }] }),
	)
	expect(() => modern.compile()).toThrow(/Standard 14/u)
})
