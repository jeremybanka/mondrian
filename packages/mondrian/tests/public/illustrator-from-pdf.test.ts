import { readFileSync } from "node:fs"
import { deflateSync } from "node:zlib"
import { expect, it } from "vite-plus/test"
import {
	array,
	ascii,
	asciiTextString,
	hexString,
	gray,
	createPdfDocument,
	createPdfObjectBuilder,
	dictionary,
	name,
	parsePdf,
	rectangle,
	rgb,
	serializePdf,
	stream,
	validatePdf,
	type PdfPagesDictionary,
	type PdfDictionaryEntries,
	type PdfValue,
} from "mondrian.pdf"
import {
	artworkFromPdf,
	compileArtworkPdf,
	compileIllustratorPdf,
	serializeIllustratorScript,
	withIllustratorEditing,
} from "mondrian.pdf/illustrator"
import { renderPdf } from "mondrian.pdf/testing"

const mediaBox = rectangle(0, 0, 200, 120)
function raw(...parts: string[]) {
	return pageWith(parts)
}

function pageWith(
	parts: string[],
	options: {
		page?: PdfDictionaryEntries
		colorSpace?: PdfDictionaryEntries
		font?: PdfDictionaryEntries
		form?: PdfDictionaryEntries
		layerName?: PdfValue
		visibility?: PdfDictionaryEntries
	} = {},
) {
	const pdf = createPdfObjectBuilder()
	const pages = pdf.reserve<PdfPagesDictionary>()
	const layer =
		options.layerName === undefined
			? undefined
			: pdf.add(dictionary({ Type: name("OCG"), Name: options.layerName }))
	const resources = dictionary({
		ColorSpace: options.colorSpace && dictionary(options.colorSpace),
		Font: options.font
			? dictionary({
					F: pdf.add(
						dictionary({
							Type: name("Font"),
							Subtype: name("Type1"),
							BaseFont: name("Helvetica"),
							Encoding: name("WinAnsiEncoding"),
							...options.font,
						}),
					),
				})
			: undefined,
		XObject: options.form
			? dictionary({
					Form: pdf.add(
						stream(
							{
								Type: name("XObject"),
								Subtype: name("Form"),
								BBox: array(0, 0, 100, 100),
								...options.form,
							},
							ascii("1 2 3 4 re f"),
						),
					),
				})
			: undefined,
		Properties: layer ? dictionary({ Layer: layer }) : undefined,
	})
	const page = pdf.add(
		dictionary({
			Type: name("Page"),
			Parent: pages.ref,
			...options.page,
			Contents: array(
				...parts.map((part) =>
					pdf.add(
						stream({ Filter: name("FlateDecode") }, deflateSync(ascii(part))),
					),
				),
			),
		}),
	)
	pages.set(
		dictionary({
			Type: name("Pages"),
			Kids: array(page),
			Count: 1,
			MediaBox: array(0, 0, 100, 100),
			Resources: resources,
		}),
	)
	return pdf.build({
		version: "1.7",
		root: pdf.add(
			dictionary({
				Type: name("Catalog"),
				Pages: pages.ref,
				OCProperties: layer
					? dictionary({
							OCGs: array(layer),
							D: dictionary({
								BaseState: name("ON"),
								OFF: array(layer),
								...options.visibility,
							}),
						})
					: undefined,
			}),
		),
	})
}

it("bridges a builder, its graph and its serialized pages without changing the source", () => {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Helvetica")
	const ink = rgb(0.1, 0.2, 0.3)
	const text = pdf.text((t) =>
		t
			.font(font, 12)
			.fillColor(ink)
			.moveText(10, 90)
			.leading(16)
			.show("Café ")
			.show("€")
			.nextLine()
			.show("along the coast.")
			.moveText(5, -32)
			.show("End"),
	)
	const group = pdf.optionalContentGroup({ name: "Notes" })
	pdf.setPages(
		pdf.page({ mediaBox, content: [pdf.optionalContent(group, [text])] }),
	)
	const bytes = pdf.serialize()
	const doc = parsePdf(bytes)
	const before = serializePdf(doc)
	const art = artworkFromPdf(doc)
	expect(art).toEqual(artworkFromPdf(pdf))
	expect(art).toEqual(artworkFromPdf(pdf.compile()))
	expect(art.layers).toMatchObject([
		{
			name: "Notes",
			visible: true,
			items: [
				{
					kind: "areaText",
					lines: ["Café €", "along the coast."],
					at: [10, 90],
					font: "ArialMT",
					fill: ink,
					size: 12,
					leading: 16,
					flow: "reflow",
					width: 190,
					firstBaseline: 12,
					height: 31,
				},
				{ kind: "pointText", at: [15, 42], text: "End", font: "ArialMT" },
			],
		},
	])
	expect(validatePdf(compileIllustratorPdf(art))).toEqual([])
	expect(serializeIllustratorScript(art)).toContain("along the coast.")
	const mapped = artworkFromPdf(doc, {
		fonts: { Helvetica: "AnotherFace" },
		areaText: ({ lines }) =>
			lines.length === 1
				? null
				: { width: 123, height: 50, firstBaseline: 9, flow: "fixed" },
	})
	expect(mapped.layers[0]!.items[0]).toMatchObject({
		font: "AnotherFace",
		flow: "fixed",
		width: 123,
		height: 50,
		firstBaseline: 9,
	})
	expect(
		artworkFromPdf(doc, { areaText: () => null }).layers[0]!.items.map(
			(i) => i.kind,
		),
	).toEqual(["pointText", "pointText", "pointText"])
	expect(serializePdf(doc)).toEqual(before)
})

// Same stream boundaries, page clip, reflected CTM, duplicate closing
// anchor and even-odd paint used by create-design's PDF projection.
it("keeps compound contours together across compressed streams and flips the page exactly once", async () => {
	const pdf = raw(
		"q\n0 0 100 100 re W n\n1 0 0 -1 -10 120 cm",
		"0.8 0.3 0.1 rg 0 G 2 w 1 J 0 j 10 M [] 0 d 20 30 m 100 30 l 100 110 l 20 110 l 20 30 l h 40 50 m 80 50 l 80 90 l 40 90 l 40 50 l h B*",
		"Q",
	)
	const art = artworkFromPdf(parsePdf(serializePdf(pdf)))
	expect(art.layers[0]!.items).toMatchObject([
		{
			kind: "path",
			fillRule: "evenodd",
			closed: true,
			points: [
				{ at: [10, 90] },
				{ at: [90, 90] },
				{ at: [90, 10] },
				{ at: [10, 10] },
			],
			subpaths: [
				{
					closed: true,
					points: [
						{ at: [30, 70] },
						{ at: [70, 70] },
						{ at: [70, 30] },
						{ at: [30, 30] },
					],
				},
			],
			stroke: { cap: "round", width: 2 },
		},
	])
	const out = compileIllustratorPdf(art)
	const pixels = async (doc: typeof pdf) =>
		(await renderPdf(serializePdf(doc), { resolution: 72 })).pages[0]!.pixels
	expect(await pixels(out)).toEqual(await pixels(pdf))
	expect(artworkFromPdf(compileArtworkPdf(art))).toEqual(art)
})

it("normalizes nested pages, rotation, offsets, reusable forms, cubic closures and scaled stroke state", () => {
	const pdf = createPdfDocument()
	const form = pdf.form({
		bbox: rectangle(0, 0, 80, 80),
		matrix: [1, 0, 0, 1, 5, 10],
		content: [
			pdf.graphics((g) =>
				g
					.grayFill(0.5)
					.rgbStroke(1, 0, 0)
					.lineWidth(2)
					.lineCap("square")
					.moveTo(15, 20)
					.lineTo(40, 30)
					.curveTo(30, 45, 15, 40, 15, 20)
					.closePath()
					.fillAndStroke(),
			),
		],
	})
	const hidden = pdf.optionalContentGroup({ name: "Café" })
	pdf.setOptionalContentConfiguration({ baseState: "OFF" })
	pdf.setPages(
		pdf.pages(
			pdf.page({
				mediaBox: rectangle(10, 20, 210, 140),
				rotation: 90,
				content: [pdf.optionalContent(hidden, [form])],
			}),
		),
		pdf.page({
			mediaBox,
			content: [
				pdf.optionalContent(hidden, [
					pdf.transform([2, 0, 0, 2, 10, 0], [form]),
				]),
			],
		}),
	)
	const art = artworkFromPdf(pdf)
	expect(art.artboards).toEqual([
		{ name: "Page 1", width: 120, height: 200 },
		{ name: "Page 2", width: 200, height: 120 },
	])
	expect(art.layers).toMatchObject([
		{
			name: "Café",
			visible: false,
			items: [
				{
					artboard: 0,
					kind: "path",
					closed: true,
					fill: gray(0.5),
					points: [
						{ at: [10, 190], incoming: [30, 190] },
						{ at: [20, 165], outgoing: [35, 175] },
					],
					stroke: { width: 2, cap: "square" },
				},
				{
					artboard: 1,
					points: [
						{ at: [50, 60], incoming: [50, 100] },
						{ at: [100, 80], outgoing: [80, 110] },
					],
					stroke: { width: 4 },
				},
			],
		},
	])
})

it("honors paint order with unlayered content and rejects contradictory layer stacks", () => {
	const pdf = createPdfDocument()
	const front = pdf.optionalContentGroup({ name: "Front" })
	const back = pdf.optionalContentGroup({ name: "Back" })
	const rect = pdf.graphics((g) => g.rectangle(0, 0, 10, 10).fill())
	const a = pdf.optionalContent(front, [rect])
	const b = pdf.optionalContent(back, [rect])
	pdf.setPages(pdf.page({ mediaBox, content: [rect, b, rect, a] }))
	expect(artworkFromPdf(pdf).layers.map((l) => l.name)).toEqual([
		"Layer 1",
		"Back",
		"Layer 2",
		"Front",
	])
	pdf.setPages(pdf.page({ mediaBox, content: [a, b, a] }))
	expect(() => artworkFromPdf(pdf)).toThrow(/Interleaved/u)
})

it.each([
	["0 0 1 k", "k at decoded offset"],
	["0 0 m 1 1 l W n", "clipping"],
	["2 0 0 1 0 0 cm 0 0 2 2 re S", "nonuniform"],
	["[4 1] 0 d 0 0 2 2 re S", "dash"],
	["0 w 0 0 2 2 re S", "hairlines"],
	["BT 4 Tr ET", "rendering mode"],
	["BT [(a) 9] TJ ET", "no font"],
	["Q", "Unmatched"],
	["ET", "Expected BT"],
	["BT BT", "Nested BT"],
	["BT 1 Tj", "text string"],
	["BT (x) TJ", "TJ array"],
	["BT [30] TJ", "Positioned glyphs"],
	["BT /Missing 10 Tf", "Missing Font"],
	["EMC", "marked content"],
	["/Spot cs", "spot ink"],
	["3 J", "line cap"],
	["0 0 d", "dash array"],
	["1 /x m", "finite number"],
	["1 1 l", "open subpath"],
	["h", "No path"],
	["S", "nonempty path"],
	["0 0 100 100 re W S", "clipping"],
	["q", "Unfinished"],
	["1 m", "operand count"],
	["0 0 m 1 1 l 2 2 l h 0.5 zzz", "Unsupported PDF operator"],
])("rejects unrepresentable or malformed content %s", (input, message) => {
	expect(() => artworkFromPdf(raw(input))).toThrow(message)
})

it("retains clipped forms and rotated point text", () => {
	const pdf = createPdfDocument()
	const face = pdf.standardFont("Helvetica")
	const clipped = pdf.form({
		bbox: rectangle(0, 0, 10, 10),
		content: [pdf.graphics((g) => g.rectangle(0, 0, 50, 50).fill())],
	})
	pdf.setPages(pdf.page({ mediaBox, content: [clipped] }))
	expect(artworkFromPdf(pdf).layers[0]!.items[0]).toMatchObject({
		kind: "group",
		clip: [10, 0, 0, 10, 0, 0],
	})
	const label = pdf.text((t) => t.font(face, 10).show("Hello"))
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [pdf.transform([0, 1, -1, 0, 60, 10], [label])],
		}),
	)
	expect(artworkFromPdf(pdf).layers[0]!.items[0]).toMatchObject({
		transform: [0, 1, -1, 0],
	})
})

it("preserves explicit leading when a single line is known to be an area frame", () => {
	const pdf = createPdfDocument()
	const face = pdf.standardFont("Helvetica")
	const text = pdf.text((t) =>
		t.font(face, 10).leading(17).moveText(20, 30).show("One line"),
	)
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [pdf.transform([2, 0, 0, 2, 1, 2], [text])],
		}),
	)
	const art = artworkFromPdf(pdf, {
		areaText: () => ({
			width: 140,
			height: 50,
			firstBaseline: 18,
			flow: "reflow",
		}),
	})
	expect(art.layers[0]!.items[0]).toMatchObject({
		kind: "areaText",
		leading: 34,
		size: 20,
		at: [41, 62],
	})
})

it("retains knockout, overprint and CMYK paint", () => {
	const pdf = createPdfDocument()
	function painted(overprint: boolean) {
		return pdf.graphics((g) =>
			g
				.paintState({
					fillOverprint: overprint,
					strokeOverprint: false,
					overprintMode: 1,
				})
				.rectangle(1, 2, 3, 4)
				.fill(),
		)
	}
	pdf.setPages(pdf.page({ mediaBox, content: [painted(false)] }))
	expect(artworkFromPdf(pdf).layers[0]!.items[0]).toMatchObject({
		kind: "rectangle",
		at: [1, 2],
	})
	pdf.setPages(pdf.page({ mediaBox, content: [painted(true)] }))
	expect(artworkFromPdf(pdf).layers[0]!.items[0]).toMatchObject({
		paintState: { fillOverprint: true },
	})
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [
				pdf.graphics((g) =>
					g.cmykFill(1, 0, 0, 0).rectangle(0, 0, 10, 10).fill(),
				),
			],
		}),
	)
	expect(artworkFromPdf(pdf).layers[0]!.items[0]).toMatchObject({
		fill: { space: "DeviceCMYK" },
	})
	const image = pdf.jpeg(
		readFileSync(new URL("./fixtures/print-images/rgb.jpg", import.meta.url)),
	)
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [pdf.graphics((g) => g.drawImage(image, 0, 0, 10, 10))],
		}),
	)
	expect(artworkFromPdf(pdf).layers[0]!.items[0]).toMatchObject({
		kind: "image",
		matrix: [10, 0, 0, 10, 0, 0],
	})
})

it("decodes adjacent hex and literal runs, repeated lines and explicit text matrices", () => {
	const source = pageWith(
		[
			"BT /F 10 Tf 100 Tz 0 Ts 0 Tw 0 Tc 0 Tr 1 0 0 1 10 90 Tm [(Caf) 0 <E9>] TJ 0 -12 TD (two) Tj (three) ' ET",
		],
		{ font: {} },
	)
	expect(artworkFromPdf(source).layers[0]!.items).toMatchObject([
		{
			kind: "areaText",
			at: [10, 90],
			lines: ["Café", "two", "three"],
			leading: 12,
		},
	])
	const mixed = pageWith(["BT /F 10 Tf (A) Tj 1 g (B) Tj ET"], { font: {} })
	expect(artworkFromPdf(mixed).layers[0]!.items[0]).toMatchObject({
		text: "AB",
		runs: [{ length: 1 }, { length: 1 }],
	})
})

it("requires an explicit installed face for subset fonts and refuses custom encodings", () => {
	const text = ["BT /F 12 Tf (Test) Tj ET"]
	const subset = pageWith(text, { font: { BaseFont: name("ABCDEF+Custom") } })
	expect(() => artworkFromPdf(subset)).toThrow(/subset font/u)
	expect(
		artworkFromPdf(subset, { fonts: { "ABCDEF+Custom": "Installed" } })
			.layers[0]!.items[0],
	).toMatchObject({ font: "Installed" })
	expect(() =>
		artworkFromPdf(
			pageWith(text, { font: { Encoding: name("MacRomanEncoding") } }),
		),
	).toThrow(/WinAnsi/u)
	expect(() =>
		artworkFromPdf(pageWith(text, { font: { BaseFont: undefined } })),
	).toThrow(/BaseFont/u)
})

it("scales the page and expands a page-sized form without losing its local state", () => {
	const doc = pageWith(["/Form Do 10 10 m 20 30 40 40 v 60 60 80 40 y s"], {
		page: { UserUnit: 2, CropBox: array(0, 0, 100, 100) },
		form: {},
	})
	const art = artworkFromPdf(doc)
	expect(art.artboards[0]).toMatchObject({ width: 200, height: 200 })
	expect(art.layers[0]!.items).toMatchObject([
		{ kind: "rectangle", at: [2, 4], width: 6, height: 8 },
		{
			kind: "path",
			closed: true,
			points: [
				{ at: [20, 20], outgoing: [20, 20] },
				{ at: [80, 80], incoming: [40, 60], outgoing: [120, 120] },
				{ at: [160, 80], incoming: [160, 80] },
			],
		},
	])
})

it.each([
	[{ CropBox: array(0, 0, 50, 50) }, "CropBox"],
	[{ Annots: array(dictionary({ Subtype: name("Link") })) }, "annotations"],
	[{ UserUnit: 0 }, "user unit"],
] as const)("rejects incompatible page attributes %j", (page, message) => {
	expect(() => artworkFromPdf(pageWith([""], { page }))).toThrow(message)
})

it.each([
	[{ Group: dictionary({ S: name("Transparency") }) }, "Form group"],
	[{ Matrix: array(1, 2) }, "six matrix entries"],
	[{ Matrix: 1 }, "Form matrix"],
	[{ BBox: array(1, 2) }, "Form BBox"],
] as const)("fails explicitly on unsafe Form XObjects %j", (form, message) => {
	expect(() => artworkFromPdf(pageWith(["/Form Do"], { form }))).toThrow(
		message,
	)
})

it("retains empty artboards and scopes layer visibility across marked content", () => {
	const pdf = createPdfDocument()
	pdf.setPages(pdf.page({ mediaBox }))
	expect(artworkFromPdf(pdf).layers).toMatchObject([
		{ name: "Layer 1", items: [] },
	])
	const content = [
		"/OC /Layer BDC /Artifact BMC 1 1 4 4 re f EMC EMC 0 0 8 8 re f",
	]
	const art = artworkFromPdf(
		pageWith(content, { layerName: asciiTextString("Layer 1") }),
	)
	expect(art.layers.map((l) => [l.name, l.visible, l.items.length])).toEqual([
		["Layer 1", false, 1],
		["Layer 2", true, 1],
	])
	const utf = hexString(new TextEncoder().encode("\uFEFFCafé"))
	expect(
		artworkFromPdf(pageWith(content, { layerName: utf })).layers[0]!.name,
	).toBe("Café")
	expect(() =>
		artworkFromPdf(
			pageWith(content, { layerName: hexString(Uint8Array.of(200)) }),
		),
	).toThrow(/layer name encoding/u)
	expect(() =>
		artworkFromPdf(pageWith(content, { layerName: name("invalid") })),
	).toThrow(/layer name/u)
	const layerName = asciiTextString("Print")
	expect(() =>
		artworkFromPdf(
			pageWith(content, {
				layerName,
				visibility: { BaseState: name("Unchanged") },
			}),
		),
	).toThrow(/Indeterminate/u)
	expect(() =>
		artworkFromPdf(pageWith(content, { layerName, visibility: { ON: 1 } })),
	).toThrow(/visibility list/u)
	expect(() =>
		artworkFromPdf(
			pageWith(content, {
				layerName,
				visibility: { ON: array(dictionary({})) },
			}),
		),
	).toThrow(/Unknown optional/u)
	expect(() =>
		artworkFromPdf(pageWith(["/OC /Unknown BDC EMC"], { layerName })),
	).toThrow(/membership/u)
})

it("keeps classified processing steps out of ordinary RGB artwork", () => {
	const pdf = createPdfDocument()
	pdf.optionalContentGroup({
		name: "Cut",
		processingStep: { group: "Structural", type: "Cutting" },
	})
	pdf.setPages(pdf.page({ mediaBox }))
	expect(() => artworkFromPdf(pdf)).toThrow(/Processing-step/u)
})

it("preserves even-odd fill without a stroke and validates both builder fill methods", () => {
	const pdf = createPdfDocument()
	const content = pdf.graphics((g) =>
		g.rectangle(0, 0, 50, 50).rectangle(5, 5, 10, 10).fill("evenodd"),
	)
	pdf.setPages(pdf.page({ mediaBox, content: [content] }))
	const art = artworkFromPdf(pdf)
	expect(art.layers[0]!.items[0]).toMatchObject({
		kind: "path",
		fillRule: "evenodd",
	})
	expect(artworkFromPdf(compileArtworkPdf(art))).toEqual(art)
	for (const method of ["fill", "fillAndStroke"] as const) {
		expect(() =>
			pdf.graphics((g) => g[method]("invalid" as "evenodd")),
		).toThrow(/fill rule/u)
	}
})

it("declines unmodeled font metrics, optional-content policies and unsupported operators during augmentation", async () => {
	const custom = pageWith(["BT /F 10 Tf (A) Tj ET"], {
		font: { Widths: array(980) },
	})
	await expect(
		withIllustratorEditing(
			pageWith(["BT /F 12 Tf <0141> Tj ET"], { font: {} }),
		),
	).rejects.toThrow(/WinAnsi/u)
	await expect(withIllustratorEditing(custom)).rejects.toThrow(
		/custom metrics/u,
	)
	const locked = pageWith(["1 1 10 10 re f"], {
		layerName: asciiTextString("Paper"),
		visibility: { Locked: array() },
	})
	await expect(withIllustratorEditing(locked)).rejects.toThrow(
		/layer configuration/u,
	)
	await expect(
		withIllustratorEditing(
			raw("0 0 0 1 k 1 1 10 10 re f 1 0 0 rg 20 1 10 10 re f"),
		),
	).rejects.toThrow(/CMYK/u)
	const source = raw("0.4 g 12 12 18 18 re f", "0.2 G 5 5 m 7 7 l S")
	const result = await withIllustratorEditing(source)
	expect(validatePdf(parsePdf(serializePdf(result)))).toEqual([])
	const streams = (doc: typeof source) =>
		doc.objects.filter((o) => (o.value as { kind?: string })?.kind === "stream")
	expect(streams(result).slice(0, 2)).toEqual(streams(source))
})

it("does not silently replace calibrated colors or lose empty lines", async () => {
	await expect(
		withIllustratorEditing(
			pageWith(["1 0 0 rg 1 2 3 4 re f"], {
				colorSpace: { DefaultRGB: name("DeviceRGB") },
			}),
		),
	).rejects.toThrow(/default color space/u)
	const blank = pageWith(["BT /F 10 Tf 13 TL (A) Tj T* () Tj T* (B) Tj ET"], {
		font: {},
	})
	await expect(
		withIllustratorEditing(blank, { areaText: () => null }),
	).rejects.toThrow(/blank lines/u)
})

it("scopes partial clipping rectangles through q/Q without clipping later siblings", () => {
	const art = artworkFromPdf(
		raw("q 20 10 12 14 re W* n 0 0 50 50 re f Q 1 2 3 4 re f"),
	)
	expect(art.layers[0]!.items).toMatchObject([
		{
			kind: "group",
			clip: [12, 0, 0, 14, 20, 10],
			items: [{ kind: "rectangle" }],
		},
		{ kind: "rectangle" },
	])
})
