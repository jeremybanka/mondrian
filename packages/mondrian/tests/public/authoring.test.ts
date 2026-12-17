import { readFileSync } from "node:fs"
import { expect, it } from "vite-plus/test"
import {
	createPdfDocument,
	rectangle,
	rgb,
	gray,
	cmyk,
	separation,
	spot,
	parsePdf,
	validatePdf,
	serializePdf,
	type PdfPaint,
	type PdfTextStyle,
	type PdfContour,
	type PdfTextOptions,
	type PdfPathOptions,
	type PdfTextFrame,
	type PdfContent,
} from "mondrian.pdf"
import {
	withIllustratorEditing,
	artworkFromPdf,
	compileIllustratorPdf,
	serializeIllustratorScript,
	compileArtworkPdf,
} from "mondrian.pdf/illustrator"
import { renderPdf } from "mondrian.pdf/testing"

const mediaBox = rectangle(0, 0, 300, 160)
const fill = rgb(0.12, 0.43, 0.23)
const paint: PdfPaint = {
	fill,
	stroke: { color: gray(0.1), width: 2, cap: "round" },
}
const at = [10, 40] as const
const frame: PdfTextFrame = {
	width: 120,
	height: 36,
	firstBaseline: 10,
	flow: "reflow",
}
const contour: PdfContour = {
	closed: true,
	points: [
		{ at: [1, 2], incoming: [0, 12] },
		{ at: [10, 10], outgoing: [5, 13] },
		{ at: [20, 20] },
	],
}

it("retains authored alignment, the left frame edge and zero-width opportunities under a transform", async () => {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Courier")
	const label = {
		font,
		size: 10,
		at,
		lines: ["a\u200bb", "c"],
		leading: 12,
		frame: { ...frame, align: "right" as const },
	} satisfies PdfTextOptions
	const text = pdf.text(label)
	label.lines[0] = "changed"
	label.frame.width = 1
	pdf.setPages(
		pdf.page({ mediaBox, content: [pdf.transform({ scale: 2 }, [text])] }),
	)
	const source = artworkFromPdf(pdf)
	expect(source.layers[0]!.items).toMatchObject([
		{
			kind: "areaText",
			align: "right",
			at: [20, 80],
			width: 240,
			lines: ["a\u200bb", "c"],
			leading: 24,
		},
	])
	const result = await withIllustratorEditing(pdf)
	expect(validatePdf(result)).toEqual([])
	const bytes = Buffer.from(serializePdf(result)).toString("latin1")
	expect(bytes).toContain("108 0 Td\n(ab) Tj\nT*\n6 0 Td\n(c) Tj")
	const invalid: PdfTextFrame = {
		...frame,
		// @ts-expect-error Full justification needs spacing and last-line policies.
		align: "justify",
	}
	expect(() => pdf.text({ ...label, frame: invalid })).toThrow(/alignment/u)
	expect(() => pdf.text({ at, font, size: 10, text: "a\u200bb" })).toThrow(
		/U\+200B/u,
	)
})

it("keeps named editable items, exact scaled frames and nested groups without compiling or leaking metadata", async () => {
	const pdf = createPdfDocument()
	const style: PdfTextStyle = {
		font: pdf.standardFont("Helvetica"),
		size: 9,
		fill: rgb(1, 0.98, 0.8),
	}
	const lines = ["Sea breeze"]
	const box = { ...frame }
	const label = pdf.text({
		...style,
		name: "Advice",
		at,
		lines,
		leading: 12,
		frame: box,
	})
	lines[0] = "changed"
	box.width = 1
	const nested = pdf.group({
		content: [
			pdf.rectangle({
				name: "Field",
				at: [0, 0],
				width: 140,
				height: 70,
				...paint,
			}),
		],
	})
	const children = [
		nested,
		label,
		pdf.text({ ...style, name: "Title", at: [10, 55], text: "Coastal garden" }),
	]
	const group = pdf.group({ name: "Garden", content: children })
	children.length = 0
	pdf.setPages(
		pdf.page({
			mediaBox,
			layers: [
				{
					name: "Labels",
					content: [pdf.transform({ translate: [5, 7], scale: 2 }, [group])],
				},
			],
		}),
	)
	const bytes = pdf.serialize()
	const graph = parsePdf(bytes)
	expect(validatePdf(graph)).toEqual([])
	const publicArt = artworkFromPdf(graph)
	expect(publicArt.layers[0]!.items.map((i) => i.kind)).toEqual([
		"rectangle",
		"pointText",
		"pointText",
	])
	expect(publicArt.layers[0]!.items[1]).not.toHaveProperty("name")
	pdf.compile = () => {
		throw new Error("unexpected compilation")
	}
	const art = artworkFromPdf(pdf, { areaText: () => null })
	expect(art.layers).toMatchObject([
		{
			name: "Labels",
			items: [
				{
					kind: "group",
					name: "Garden",
					artboard: 0,
					items: [
						{
							kind: "group",
							items: [
								{
									name: "Field",
									kind: "rectangle",
									at: [5, 7],
									width: 280,
									height: 140,
									stroke: { width: 4, cap: "round" },
								},
							],
						},
						{
							kind: "areaText",
							name: "Advice",
							lines: ["Sea breeze"],
							font: "ArialMT",
							at: [25, 87],
							size: 18,
							leading: 24,
							width: 240,
							height: 72,
							firstBaseline: 20,
							flow: "reflow",
						},
						{
							kind: "pointText",
							name: "Title",
							text: "Coastal garden",
							at: [25, 117],
						},
					],
				},
			],
		},
	])
	expect(serializeIllustratorScript(art)).toContain("Advice")
	expect(() => compileIllustratorPdf(art)).not.toThrow()
	const proof = compileArtworkPdf(art, { fonts: { ArialMT: "Helvetica" } })
	const pixels = async (data: Uint8Array, resolution: number) =>
		Buffer.from((await renderPdf(data, { resolution })).pages[0]!.pixels)
	// At two pixels per point both the scaled and flattened paths place
	// stroke boundaries on integer pixels. Compare the two flattened
	// projections separately at 96 dpi, where an edge falls between pixels.
	const flattened = serializePdf(proof)
	expect((await pixels(bytes, 144)).equals(await pixels(flattened, 144))).toBe(
		true,
	)
	const publicProof = compileArtworkPdf(publicArt, {
		fonts: { ArialMT: "Helvetica" },
	})
	expect(
		(await pixels(serializePdf(publicProof), 96)).equals(
			await pixels(flattened, 96),
		),
	).toBe(true)
})

it("takes exact authored lines to the editable PDF and leaves wrapping to the editor", () => {
	const pdf = createPdfDocument()
	const style = {
		font: pdf.standardFont("Helvetica"),
		size: 10,
		at,
		leading: 14,
		lines: ["Beyond the", "garden gate"],
		frame,
	}
	function compose(flow: "fixed" | "reflow") {
		pdf.setPages(
			pdf.page({
				mediaBox,
				layers: [
					{
						name: "Notes",
						content: [
							pdf.text({ ...style, name: "Body", frame: { ...frame, flow } }),
						],
					},
				],
			}),
		)
		return artworkFromPdf(pdf, {
			areaText: () => {
				throw new Error("Unexpected inference")
			},
		})
	}
	const fixed = compose("fixed")
	const reference = pdf.serialize()
	expect(fixed.layers[0]!.items[0]).toMatchObject({
		kind: "areaText",
		flow: "fixed",
		lines: style.lines,
	})
	expect(serializeIllustratorScript(fixed)).toContain("garden gate")
	const live = compose("reflow")
	expect(pdf.serialize()).toEqual(reference)
	expect(live.layers[0]!.items[0]).toMatchObject({
		...frame,
		name: "Body",
		leading: 14,
	})
	expect(validatePdf(compileIllustratorPdf(live))).toEqual([])
	expect(artworkFromPdf(pdf.compile()).layers[0]!.items[0]).toMatchObject({
		width: 290,
		firstBaseline: 10,
		height: 26.5,
	})
})

it("shares cubic and compound path lowering and applies scale before rotate before translate", () => {
	const pdf = createPdfDocument()
	const path = pdf.path({
		name: "Leaf",
		...paint,
		...contour,
		fillRule: "evenodd",
		subpaths: [{ closed: false, points: [{ at: [3, 4] }, { at: [5, 6] }] }],
	})
	const matrix = [0, 2, -2, 0, 80, 10] as const
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [
				pdf.transform({ translate: [80, 10], rotate: 90, scale: [2, 2] }, [
					path,
				]),
			],
		}),
	)
	const bytes = pdf.serialize()
	const item = artworkFromPdf(pdf).layers[0]!.items[0]!
	expect(item).toMatchObject({
		kind: "path",
		name: "Leaf",
		closed: true,
		fillRule: "evenodd",
		points: [
			{ at: [76, 12], incoming: [56, 10] },
			{ at: [60, 30], outgoing: [54, 20] },
			{ at: [40, 50] },
		],
		subpaths: [{ closed: false, points: [{ at: [72, 16] }, { at: [68, 20] }] }],
	})
	expect(item).toEqual({
		...artworkFromPdf(parsePdf(bytes)).layers[0]!.items[0],
		name: "Leaf",
	})
	pdf.setPages(pdf.page({ mediaBox, content: [pdf.transform(matrix, [path])] }))
	expect(pdf.serialize()).toEqual(bytes)
	pdf.setPages(
		pdf.page({ mediaBox, content: [pdf.transform({ rotate: 30 }, [path])] }),
	)
	expect(artworkFromPdf(pdf).layers[0]!.items[0]).toMatchObject({
		stroke: { width: 2 },
	})
})

it("uses the same owned paint and image resources as the callback API", () => {
	const pdf = createPdfDocument()
	const image = pdf.jpeg(
		readFileSync(new URL("./fixtures/print-images/rgb.jpg", import.meta.url)),
	)
	const ink = separation("Coast", {
		type: "exponential",
		zero: cmyk(0, 0, 0, 0),
		full: cmyk(1, 0, 0, 0),
		exponent: 1,
	})
	const paintState = {
		fillOverprint: true,
		strokeOverprint: false,
		overprintMode: 1,
	} as const
	const tint = spot(ink, 0.5)
	const blue = cmyk(1, 1, 0, 0)
	const content = [
		pdf.rectangle({ at, width: 30, height: 40, fill: tint, paintState }),
		pdf.path({
			closed: false,
			points: [{ at }, { at: [35, 60] }],
			stroke: { color: blue, width: 2 },
		}),
		pdf.placeImage({ image, at, width: 15, height: 14 }),
	]
	const callbacks = [
		pdf.graphics((g) =>
			g
				.paintState(paintState)
				.fillColor(tint)
				.rectangle(...at, 30, 40)
				.fill(),
		),
		pdf.graphics((g) =>
			g
				.strokeColor(blue)
				.lineWidth(2)
				.lineCap("butt")
				.moveTo(...at)
				.lineTo(35, 60)
				.stroke(),
		),
		pdf.graphics((g) => g.drawImage(image, ...at, 15, 14)),
	]
	function page(items: PdfContent[]) {
		pdf.setPages(
			pdf.page({
				mediaBox,
				content: [pdf.group({ name: "Print", content: items })],
			}),
		)
		return pdf.serialize()
	}
	const bytes = page(content)
	expect(validatePdf(parsePdf(bytes))).toEqual([])
	expect(bytes).toEqual(page(callbacks))
	page([pdf.rectangle({ at, width: 10, height: 10, fill: tint })])
	expect(artworkFromPdf(pdf).layers[0]!.items[0]).toMatchObject({
		items: [{ fill: tint }],
	})
	const other = createPdfDocument()
	expect(() => other.placeImage({ image, at, width: 20, height: 20 })).toThrow(
		/another/u,
	)
	expect(() => other.group({ content })).toThrow(/another/u)
	expect(() =>
		other.text({
			at,
			font: pdf.standardFont("Helvetica"),
			size: 10,
			text: "x",
		}),
	).toThrow(/another/u)
})

it("converts scoped callback state the same way through both routes", () => {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Helvetica")
	const item = pdf.graphics((g) =>
		g.concatMatrix(1, 0, 0, 1, 10, 20).moveTo(1, 2).lineTo(3, 4).stroke(),
	)
	const lead = pdf.text((t) =>
		t.font(font, 10).leading(18).setTextMatrix(1, 0, 0, 1, 20, 70).show("A"),
	)
	const text = pdf.text((t) =>
		t.font(font, 10).moveText(20, 45).show("B").nextLine().show("C"),
	)
	const isolated = pdf.text({
		at,
		font,
		size: 8,
		lines: ["D", "E"],
		leading: 12,
		paintState: {
			fillOverprint: false,
			strokeOverprint: false,
			overprintMode: 0,
		},
	})
	const front = pdf.optionalContentGroup({ name: "Front" })
	pdf.setOptionalContentConfiguration({ baseState: "OFF", on: [front] })
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [item, lead, isolated, text, pdf.optionalContent(front, [item])],
			layers: [{ name: "Empty", visible: false, content: [] }],
		}),
	)
	const options = { fonts: { Helvetica: "MyFace" } }
	const direct = artworkFromPdf(pdf, options)
	expect(direct).toEqual(artworkFromPdf(pdf.compile(), options))
	expect(direct.layers.flatMap((l) => l.items)).toContainEqual(
		expect.objectContaining({ font: "MyFace", leading: 18, lines: ["B", "C"] }),
	)
})

it("checks editing boundaries, partial Form clips and unsupported callback text", () => {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Courier")
	const path = pdf.path({ ...contour, fill })
	const group = pdf.group({ content: [path] })
	const a = pdf.optionalContentGroup({ name: "A" })
	const b = pdf.optionalContentGroup({ name: "B" })
	function draw(handle: PdfContent) {
		pdf.setPages(pdf.page({ mediaBox, content: [handle] }))
		return artworkFromPdf(pdf)
	}
	expect(() =>
		draw(pdf.group({ content: [pdf.optionalContent(a, [path])] })),
	).toThrow(/span layers/u)
	expect(() =>
		draw(pdf.optionalContent(b, [pdf.optionalContent(a, [path])])),
	).toThrow(/membership/u)
	expect(() =>
		draw(pdf.form({ bbox: rectangle(0, 0, 10, 10), content: [group] })),
	).not.toThrow()
	const form = pdf.form({ bbox: rectangle(0, 0, 40, 40), content: [group] })
	expect(
		draw(pdf.group({ content: [form] })).layers.flatMap((l) => l.items),
	).toHaveLength(1)
	expect(validatePdf(pdf.compile())).toEqual([])
	expect(() =>
		draw(pdf.text((t) => t.font(font, 12).rise(2).show("Hi"))),
	).not.toThrow()
	expect(() =>
		draw(pdf.text((t) => t.font(font, 12).renderingMode(1).show("Hi"))),
	).not.toThrow()
	expect(() => draw(pdf.graphics((g) => g.moveTo(1, 2)))).toThrow(/Unfinished/u)
})

it("rejects malformed descriptions and contradictory layout", () => {
	const pdf = createPdfDocument()
	const basic = { at, font: pdf.standardFont("Helvetica"), size: 12 }
	const lines = { ...basic, lines: ["A", "B"], leading: 16 }
	const bad = (v: unknown) => () =>
		pdf.text({ ...lines, ...(v as object) } as PdfTextOptions)
	expect(bad({ text: "also" })).toThrow(/either/u)
	expect(bad({ lines: [] })).toThrow(/lines/u)
	expect(bad({ lines: ["a\nb"] })).toThrow(/line breaks/u)
	expect(bad({ leading: 0 })).toThrow(/Leading/u)
	expect(bad({ frame: { ...frame, height: 26 } })).toThrow(/baselines/u)
	expect(bad({ frame: { ...frame, flow: "auto" } })).toThrow(/flow/u)
	expect(bad({ name: " " })).toThrow(/name/u)
	expect(bad({ at: [1, 2, 3] })).toThrow(/coordinates/u)
	// @ts-expect-error Frame intent belongs to explicitly spaced lines.
	expect(() => pdf.text({ ...basic, text: "x", frame })).toThrow(
		/require lines/u,
	)
	// @ts-expect-error A path must paint something.
	expect(() => pdf.path(contour)).toThrow(/fill or stroke/u)
	expect(() => pdf.path({ ...contour, points: [], fill })).toThrow(/anchors/u)
	expect(() =>
		pdf.path({ ...contour, fill, subpaths: 1 } as unknown as PdfPathOptions),
	).toThrow(/subpaths/u)
	expect(() => pdf.rectangle({ at, width: 1, height: 0, fill })).toThrow(
		/Height/u,
	)
	expect(() => pdf.transform({ rotate: NaN }, [])).toThrow(/rotation/u)
	expect(() => pdf.transform({}, [])).toThrow(/translate/u)
	expect(() => pdf.transform({ scale: Infinity }, [])).toThrow(/coordinates/u)
})

it("carries legacy leading through page scopes while keeping declarative labels isolated", () => {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Helvetica")
	const setLeading = pdf.text((t) => t.font(font, 10).leading(20))
	const lines = pdf.text((t) =>
		t.font(font, 10).moveText(10, 80).show("One").nextLine().show("Two"),
	)
	const label = pdf.text({ font, size: 10, at, text: "Label" })
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [setLeading, label],
			layers: [{ name: "Text", content: [lines] }],
		}),
	)
	const direct = artworkFromPdf(pdf)
	expect(direct).toEqual(artworkFromPdf(pdf.compile()))
	expect(direct.layers[1]!.items[0]).toMatchObject({
		leading: 20,
		lines: ["One", "Two"],
	})
})

it("declares outlined labels and filled area text with a shared stroke and no paint leakage", async () => {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Helvetica")
	const stroke = { width: 0.75, color: rgb(1, 0, 0) }
	const style: PdfTextStyle = { font, size: 10, stroke }
	const first = pdf.text({ ...style, at, text: "Outline" })
	const second = pdf.text({
		...style,
		fill,
		at: [10, 100],
		lines: ["First", "Second"],
		leading: 12,
		frame,
	})
	stroke.width = 3
	pdf.setPages(
		pdf.page({
			mediaBox,
			content: [
				first,
				second,
				pdf.text({ font, size: 10, at: [10, 20], text: "Default" }),
			],
		}),
	)
	for (const source of [pdf, parsePdf(pdf.serialize())]) {
		const opts = {
			areaText: ({ lines }: { lines: readonly string[] }) =>
				lines.length > 1 ? frame : null,
		}
		const items = artworkFromPdf(source, opts).layers[0]!.items
		expect(items).toMatchObject([
			{
				kind: "pointText",
				renderingMode: 1,
				strokeColor: stroke.color,
				strokeWidth: 0.75,
			},
			{
				kind: "areaText",
				renderingMode: 2,
				fill,
				strokeColor: stroke.color,
				strokeWidth: 0.75,
			},
			{ kind: "pointText", fill: gray(0) },
		])
		expect(items[2]).not.toHaveProperty("strokeColor")
		expect(items[2]).not.toHaveProperty("strokeWidth")
		expect(validatePdf(await withIllustratorEditing(source, opts))).toEqual([])
	}
})

it("distinguishes valid PDF line settings from representable live text strokes", async () => {
	const pdf = createPdfDocument()
	const label = {
		font: pdf.standardFont("Helvetica"),
		at,
		size: 10,
		text: "Type",
	}
	for (const width of [NaN, -1, Infinity])
		expect(() =>
			pdf.text({ ...label, stroke: { width, color: fill } }),
		).toThrow(/line width/u)
	expect(() =>
		pdf.text({
			...label,
			stroke: { width: 1, color: fill, cap: "bad" as "butt" },
		}),
	).toThrow(/line cap/u)
	for (const cap of ["round", "square"] as const) {
		pdf.setPages(
			pdf.page({
				mediaBox,
				content: [
					pdf.text({ ...label, stroke: { color: fill, width: 1, cap } }),
				],
			}),
		)
		for (const source of [pdf, parsePdf(pdf.serialize())]) {
			expect(artworkFromPdf(source).layers[0]!.items[0]).toMatchObject({
				strokeCap: cap,
			})
			await expect(withIllustratorEditing(source)).resolves.toBeDefined()
		}
	}
	for (const [stroke, reason] of [
		[{ width: 0, color: fill }, /hairline/u],
		[{ width: 0.123456, color: fill }, /five decimal places/u],
	] as const) {
		pdf.setPages(
			pdf.page({ mediaBox, content: [pdf.text({ ...label, stroke })] }),
		)
		const parsed = parsePdf(pdf.serialize())
		expect(validatePdf(parsed)).toEqual([])
		for (const source of [pdf, parsed])
			await expect(withIllustratorEditing(source)).rejects.toThrow(reason)
	}
})

it("scales a stroke by the graphics transform and rejects anisotropic outlines", async () => {
	const pdf = createPdfDocument()
	const text = pdf.text({
		font: pdf.standardFont("Helvetica"),
		size: 12,
		at,
		text: "T",
		stroke: { width: 0.75, color: fill },
	})
	for (const scale of [2, [2, 0.5]] as const) {
		pdf.setPages(
			pdf.page({ mediaBox, content: [pdf.transform({ scale }, [text])] }),
		)
		for (const source of [pdf, parsePdf(pdf.serialize())]) {
			if (scale === 2)
				expect(artworkFromPdf(source).layers[0]!.items[0]).toMatchObject({
					size: 24,
					strokeWidth: 1.5,
				})
			else
				await expect(withIllustratorEditing(source)).rejects.toThrow(
					/nonuniform/u,
				)
		}
	}
})
