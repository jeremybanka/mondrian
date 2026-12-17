import {
	compileIllustratorPdfAsync,
	withIllustratorEditing as browserEditing,
} from "../../src/illustrator-browser.ts"
import {
	inkFrame,
	inkLabel,
	inkParagraph,
} from "../../examples/illustrator-text-ink.ts"
import { renderPdfPlateCoverage } from "../../src/testing.ts"
import {
	characterInks,
	strokeLabel,
	strokeRuns,
	tintSteps,
} from "../../examples/illustrator-text-strokes.ts"
import {
	strokeTransform,
	strokeTransforms,
} from "../../examples/illustrator-text-transforms.ts"
import { fontProof } from "../../examples/illustrator-font-bindings.ts"
import { blackParagraph } from "../../examples/illustrator-area-entry.ts"
import { alphaProof, typeProof } from "../../examples/illustrator-coverage.ts"
import { compoundProof } from "../../examples/illustrator-from-pdf.ts"
import { readFileSync } from "node:fs"
import { zstdDecompressSync } from "node:zlib"
import { expect, it } from "vite-plus/test"
import {
	editableCoastalGarden,
	editableCoastalGardenPdf,
} from "../../examples/coastal-garden.ts"
import {
	cmyk,
	selectPdfOptionalContent,
	separation,
	spot,
	createPdfDocument,
	rectangle,
	name,
	parsePdf,
	rgb,
	serializePdf,
	stream,
	validatePdf,
	type PdfDictionary,
	type PdfReference,
	type PdfStream,
} from "../../src/index.ts"
import {
	artworkFromPdf,
	serializeIllustratorScript,
	withIllustratorEditing,
	compileIllustratorPdf,
	type ArtworkDocument,
} from "../../src/illustrator.ts"
import { decodeStructureStream } from "../../src/parser/filters.ts"

function extract(file: Uint8Array) {
	const doc = parsePdf(file)
	expect(validatePdf(doc)).toEqual([])
	const get = (ref: unknown) =>
		doc.objects.find(
			(o) => o.objectNumber === (ref as PdfReference).objectNumber,
		)!.value
	const page = doc.objects
		.map((o) => o.value as PdfDictionary)
		.find(
			(v) => (v?.entries?.Type as { value?: string })?.value === "Page",
		)!.entries
	const piece = (
		get((page.PieceInfo as PdfDictionary).entries.Illustrator) as PdfDictionary
	).entries
	expect(piece.LastModified).toEqual(page.LastModified)
	const info = (get(piece.Private) as PdfDictionary).entries
	expect(info).toMatchObject({
		CreatorVersion: 31,
		RoundtripVersion: 31,
		ContainerVersion: 11,
		RoundtripStreamType: 2,
	})
	const blocks = Array.from(
		{ length: Number(info.NumBlock) },
		(_, i) => (get(info["AIPDFPrivateData" + (i + 1)]) as PdfStream).data,
	)
	for (const block of blocks.slice(0, -1)) expect(block).toHaveLength(65536)
	const bytes = Buffer.concat(blocks)
	const tag = "%AI24_ZStandard_Data"
	expect(bytes.subarray(0, tag.length).toString()).toBe(tag)
	const native = zstdDecompressSync(bytes.subarray(tag.length)).toString(
		"latin1",
	)
	const header = Buffer.from((get(info.AIMetaData) as PdfStream).data).toString(
		"latin1",
	)
	expect(header).toContain(
		"%%Creator: Mondrian (Adobe Illustrator(R) 24.0 compatible)\r",
	)
	expect(header).toContain("%%EndComments\r")
	expect(
		native
			.slice(0, native.indexOf("%%BeginProlog"))
			.replace(/^%%Document(?:Needed)?Fonts:[^\r]*\r/gmu, ""),
	).toBe(header)
	expect(header).not.toContain("OpenViewLayers:")
	return { native, blocks }
}
function engine(native: string) {
	const raw = native
		.split("/AI11TextDocument : /ASCII85Decode ,\r")[1]!
		.split("~>")[0]!
	const data = Buffer.from(
		raw
			.split("\r")
			.map((l) => l.slice(1))
			.join("") + "~>",
	)
	return Buffer.from(
		decodeStructureStream(
			stream({ Filter: name("ASCII85Decode") }, data),
			(v) => (typeof v === "object" && v?.kind === "reference" ? undefined : v),
			0,
		),
	).toString("latin1")
}
// Both records describe the same upper-left point and scale. Check that
// the complete layout fits and is centered, including inter-board gaps.
function checkOpeningView(native: string, width: number, height: number) {
	const modern = native.match(/^%AI10_OpenToVie: (.+)$/mu)![1]!
	const older = native.match(/^%AI9_OpenToView: (.+)$/mu)![1]!
	expect(modern.replace(" 0 0 0 2536", " 2536")).toBe(older)
	const [x, y, zoom] = older.split(" ").slice(0, 3).map(Number) as [
		number,
		number,
		number,
	]
	expect(zoom).toBeGreaterThan(0)
	expect(zoom).toBeLessThanOrEqual(16)
	expect((width / 2 - x) * zoom).toBeCloseTo(873, 3)
	expect((height / 2 + y) * zoom).toBeCloseTo(632, 3)
	expect(width * zoom).toBeLessThanOrEqual(1726)
	expect(height * zoom).toBeLessThanOrEqual(1244)
}
it("centers the initial view at small and wrapped canvas sizes", () => {
	for (const [boards, width, height] of [
		[[{ name: "Small", width: 10, height: 10 }], 10, 10],
		[
			[
				{ name: "Wide", width: 16382, height: 120 },
				{ name: "Next row", width: 400, height: 530 },
			],
			16382,
			686,
		],
	] as const) {
		const { native } = extract(
			serializePdf(
				compileIllustratorPdf({
					artboards: boards,
					layers: [{ name: "Art", items: [] }],
				}),
			),
		)
		checkOpeningView(native, width, height)
	}
})
it("keeps the artboard, ordered native layer names and distinct live stories in the saved file", () => {
	const bytes = editableCoastalGardenPdf()
	expect(Buffer.from(bytes).toString("latin1")).toContain(
		"/Creator (Mondrian) /Producer (mondrian.pdf)",
	)
	const { native } = extract(bytes)
	checkOpeningView(native, 612, 672)
	expect(native).toContain("%AI10_OpenToVie: -165.89189 5.62162 1.85 0 0 0 ")
	expect(native).toContain("485 -259 m\r485 -238 468 -221 447 -221 C")
	expect(native).toContain("612 -672 /RealPointRelToROrigin")
	expect(native.indexOf("(ArtboardArray)")).toBeLessThan(
		native.indexOf("/Recorded ,"),
	)
	expect(native).toContain("%_; /Recorded ,\r%_/Dictionary : /NotRecorded ,")
	expect([...native.matchAll(/^\((.+)\) Ln$/gmu)].map((m) => m[1])).toEqual([
		"Paper",
		"Illustration",
		"Typography",
	])
	expect(native).toContain("/XMLUID : (Planting_advice)")
	expect(native).toContain("1 J 0 j 1.2 w")
	expect(native.match(/; \/ConfiningPath ,/gu)).toHaveLength(1)
	expect(
		[...native.matchAll(/(\d+) \/StoryIndex ,/gu)].map((m) => m[1]),
	).toEqual(["0", "1", "2", "3", "4"])
	const text = engine(native)
	expect(text).not.toContain("/99 /G ")
	const stories = editableCoastalGarden.layers.flatMap((layer) =>
		layer.items.flatMap((item) => {
			if (item.kind === "areaText") return [item.lines.join(" ")]
			if (item.kind === "pointText") return [item.text]
			return []
		}),
	)
	expect(stories).toHaveLength(5)
	for (const story of stories) {
		expect(text).toContain(
			Buffer.from(story + "\r", "utf16le")
				.swap16()
				.toString("latin1"),
		)
	}
	expect(text).toContain("/1 17.0 /4 false /5 25.0")
	expect(text).toContain("/1 57.0 /4 false /5 68.4 ")
	expect(text).toContain("/1 12.0 /4 false /5 14.4 ")
})
it("partitions large payloads by compressed bytes and preserves the final native command", async () => {
	let state = 117
	const next = () =>
		((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) % 1000000) / 10000
	const art: ArtworkDocument = {
		artboards: [{ name: "A", width: 100, height: 100 }],
		layers: [
			{
				name: "Paths",
				items: [
					{
						kind: "path",
						closed: false,
						points: Array.from({ length: 12000 }, () => ({
							at: [next(), next()] as const,
						})),
						stroke: { color: rgb(0, 0, 0), width: 1 },
					},
				],
			},
		],
	}
	const { native, blocks } = extract(serializePdf(compileIllustratorPdf(art)))
	expect(blocks.length).toBeGreaterThan(1)
	expect(native.endsWith("%%EOF\r")).toBe(true)
	expect(native).not.toContain("AI11TextDocument")
	expect(native).toContain("12000 As")
	const browser = extract(serializePdf(await compileIllustratorPdfAsync(art)))
	expect(browser.blocks.length).toBeGreaterThan(1)
	expect(browser.native).toBe(native)
})

it("writes point origins, short leading values and escaped live text without a layout cache", () => {
	const art: ArtworkDocument = {
		artboards: [{ name: "A (Label)", width: 256, height: 256 }],
		layers: [
			{
				name: "Type",
				items: [
					{
						kind: "pointText",
						at: [32, 208],
						font: "ArialMT",
						size: 12,
						fill: rgb(1 / 3, 0, 0),
						text: "A (B)\\C",
					},
				],
			},
		],
	}
	const { native } = extract(serializePdf(compileIllustratorPdf(art)))
	const text = engine(native)
	expect(native).not.toContain("/ConfiningPath")
	expect(text).toContain("/0 [ 8095.0 8111.0 ]")
	expect(text).toContain("/4 false /5 14.4 ")
	expect(text).toContain("/1 [ 1.0 0.33333 0.0 0.0 ]")
	expect(text).not.toMatch(/\d+\.\d{6,}/u)
	expect(text).toContain("\x00\\(\x00B\x00\\)\x00\\\\\x00C")
})

function compoundPaint(native: string) {
	return [...native.matchAll(/([01]) XR\r\*u\r(.*?)\r\*U\r/gsu)].map(
		([, rule, body]) => ({
			rule,
			operators: body!.split("\r").filter((line) => /^[fFsSbBnN]$/u.test(line)),
		}),
	)
}

it("paints both contours of each compound path in the native M86 document", async () => {
	const source = compoundProof()
	const { native } = extract(serializePdf(await withIllustratorEditing(source)))
	expect(compoundPaint(native)).toEqual([
		{ rule: "0", operators: ["b", "b"] },
		{ rule: "1", operators: ["b", "b"] },
	])
	expect(native.match(/0\.04 0\.32 0\.31 Xa\r/gu)).toHaveLength(2)
	expect(native.match(/0\.02 0\.15 0\.16 XA\r/gu)).toHaveLength(2)
	expect(native.match(/0 J 0 j 2 w 10 M \[\]0 d\r/gu)).toHaveLength(2)
	const artwork = artworkFromPdf(source)
	expect(extract(serializePdf(compileIllustratorPdf(artwork))).native).toBe(
		native,
	)
	expect(extract(serializePdf(await browserEditing(source))).native).toBe(
		native,
	)
})

it("retains fill and stroke on first, middle and last contours, including open contours", () => {
	const contour = (x: number, closed: boolean) => ({
		closed,
		points: [
			{ at: [x, 1] as const },
			{ at: [x + 1, 2] as const },
			{ at: [x + 2, 1] as const },
		],
	})
	const path = {
		kind: "path" as const,
		...contour(1, false),
		subpaths: [contour(4, true), contour(7, false)],
	}
	const fill = rgb(0, 0.5, 0)
	const stroke = { color: rgb(0, 0, 1), width: 2 }
	const { native } = extract(
		serializePdf(
			compileIllustratorPdf({
				artboards: [{ name: "A", width: 20, height: 20 }],
				layers: [
					{
						name: "Paths",
						items: [
							{ ...path, fill },
							{ ...path, stroke },
							{ ...path, fill, stroke },
						],
					},
				],
			}),
		),
	)
	expect(compoundPaint(native)).toEqual([
		{ rule: "0", operators: ["F", "f", "F"] },
		{ rule: "0", operators: ["S", "s", "S"] },
		{ rule: "0", operators: ["B", "b", "B"] },
	])
})

it("attaches the named builder story without rebuilding it from anonymous PDF operators", async () => {
	const pdf = createPdfDocument()
	const item = pdf.text({
		name: "Shore note",
		font: pdf.standardFont("Helvetica"),
		at: [22, 70],
		size: 12,
		leading: 16,
		lines: ["One line."],
		frame: { width: 121, height: 36, firstBaseline: 13, flow: "reflow" },
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 200, 100),
			layers: [{ name: "Story", content: [item] }],
		}),
	)
	const { native } = extract(serializePdf(await withIllustratorEditing(pdf)))
	expect(native).toContain("/XMLUID : (Shore_note)")
	expect(native).toContain("/ConfiningPath")
	expect(native).toBe(
		extract(serializePdf(compileIllustratorPdf(artworkFromPdf(pdf)))).native,
	)
	const compiled = extract(
		serializePdf(await withIllustratorEditing(pdf.compile())),
	)
	expect(compiled.native).not.toContain("/ConfiningPath")
	expect(compiled.native).not.toContain("Shore_note")
})

it("keeps nested group boundaries, layer flags and globally unique XML names", async () => {
	const { groupedProof } =
		await import("../../examples/illustrator-coverage.ts")
	const { native } = extract(serializePdf(groupedProof()))
	expect(native).toMatch(/1 1 0 1 [^\r]+ Lb\r\(Paper\) Ln/u)
	expect(native).toMatch(/0 1 1 1 [^\r]+ Lb\r\(Extra\) Ln/u)
	expect(native.match(/^[uU]$/gmu)).toEqual(["u", "u", "U", "U"])
	expect(native).toContain("(_x32__tiles)")
	expect(native).toContain("(Pair__x2B__label)")
	expect(native).toContain("(Tile_x5F_1_00000000000000000002_)")
	expect(native).toMatch(
		/U\r%_\/ArtDictionary :\r%_\/XMLUID : \(_x32__tiles\)[\s\S]*\/AI11Text :/u,
	)
})

it("writes a shared font set, hard paragraphs and character runs in a single editable story", async () => {
	const { typeProof } = await import("../../examples/illustrator-coverage.ts")
	const pdf = typeProof()
	const { native } = extract(serializePdf(await withIllustratorEditing(pdf)))
	const text = engine(native)
	expect(native.match(/\/StoryIndex/gu)).toHaveLength(5)
	expect(native).toContain(
		"%%DocumentFonts: Arial-BoldMT TimesNewRomanPS-ItalicMT ArialMT CourierNewPSMT",
	)
	expect(text.match(/\/CoolTypeFont/gu)).toHaveLength(4)
	expect(text).toContain(
		Buffer.from("Salt and sun\rWind and rain\r", "utf16le")
			.swap16()
			.toString("latin1"),
	)
	expect(text).toContain("/10 << /0 0 /1 16.0 >>")
	expect(text).toContain("/8 50 ")
	expect(text).toContain("/8 150 ")
	expect(text).toContain("/9 6.0 ")
	expect(text).toContain("/56 false /57 true")
	expect(text).toContain("/2 [ 0.0 -1.0 1.0 0.0 ")
	expect(text.match(/\/6 << \/0 1 \/1 24\.0/gu)).toHaveLength(1)
	const parsed = parsePdf(pdf.serialize())
	const restored = await withIllustratorEditing(parsed, {
		areaText: ({ lines }) =>
			lines.length === 2
				? { flow: "fixed", firstBaseline: 16, width: 240, height: 55 }
				: null,
	})
	expect(engine(extract(serializePdf(restored)).native)).toBe(text)
})

it("refuses inexact tracking and singular text transforms", async () => {
	const pdf = createPdfDocument()
	const face = pdf.standardFont("Helvetica")
	for (const [spacing, scale, reason] of [
		[0.1, 1, /thousandths/u],
		[0, 0, /Singular/u],
	] as const) {
		pdf.setPages(
			pdf.page({
				mediaBox: rectangle(0, 0, 90, 90),
				content: [
					pdf.text((t) =>
						t
							.font(face, 12)
							.setTextMatrix(scale, 0, 0, 1, 10, 20)
							.characterSpacing(spacing)
							.show("A"),
					),
				],
			}),
		)
		await expect(withIllustratorEditing(pdf)).rejects.toThrow(reason)
	}
})

it("shares one native piece across page-tree leaves and offsets paths and stories together", async () => {
	const { boardsProof } = await import("../../examples/illustrator-coverage.ts")
	const builder = boardsProof()
	const source = parsePdf(builder.serialize())
	for (const pdf of [
		await withIllustratorEditing(builder),
		await withIllustratorEditing(source),
		compileIllustratorPdf(artworkFromPdf(builder)),
	]) {
		const pages = pdf.objects
			.map((o) => o.value as PdfDictionary)
			.filter((d) => (d?.entries?.Type as { value?: string })?.value === "Page")
		expect(pages).toHaveLength(2)
		const refs = pages.map(
			(d) => (d.entries.PieceInfo as PdfDictionary).entries.Illustrator,
		)
		expect(refs[0]).toEqual(refs[1])
		const { native } = extract(serializePdf(pdf))
		checkOpeningView(native, 456, 160)
		expect(native).toContain("276 0 /RealPointRelToROrigin")
		expect(native).toContain("456 -120 /RealPointRelToROrigin")
		expect(native).toContain("316 -30 m")
		expect(engine(native)).toContain("/0 [ 8249.0 8215.0 ]")
		expect(native.match(/%AI5_BeginLayer/gu)).toHaveLength(1)
		expect(native.match(/\/StoryIndex/gu)).toHaveLength(2)
		await expect(withIllustratorEditing(pdf)).rejects.toThrow(
			/already contains/u,
		)
	}
	expect(serializePdf(source)).toEqual(builder.serialize())
})

it("preserves CMYK channels, gray, inverse named tint and stroke overprint", async () => {
	const { inkProof } = await import("../../examples/illustrator-coverage.ts")
	const pdf = inkProof()
	for (const source of [pdf, parsePdf(pdf.serialize())]) {
		const { native } = extract(
			serializePdf(await withIllustratorEditing(source)),
		)
		expect(native).toContain("%AI9_ColorModel: 2")
		expect(native).toContain("0 0.8 0.9 0 k")
		expect(native).toContain("1 0 0.4 0 (Sea Glass) 0.6 x")
		expect(native).toContain("0.5 g")
		expect(native.match(/1 R\r0 0 0 1 K/gu)).toHaveLength(3)
		expect(engine(native)).toContain("/0 2 /1 [ 1.0 0.0 0.0 0.0 1.0 ]")
	}
})

it("writes exact binary sample planes with transformed image matrices from builders and parsed streams", async () => {
	const { rasterProof } = await import("../../examples/illustrator-coverage.ts")
	for (const build of [rasterProof, alphaProof]) {
		const pdf = build()
		const { native } = extract(serializePdf(await withIllustratorEditing(pdf)))
		const parsed = parsePdf(pdf.serialize())
		if (build === rasterProof)
			for (const source of [pdf, parsed]) {
				const [left, right] = artworkFromPdf(source).layers[0]!.items
				expect(
					left?.kind === "image" &&
						right?.kind === "image" &&
						left.source === right.source,
				).toBe(true)
			}
		expect(
			extract(serializePdf(await withIllustratorEditing(parsed))).native,
		).toBe(native)
		expect(
			extract(
				serializePdf(await compileIllustratorPdfAsync(artworkFromPdf(pdf))),
			).native,
		).toBe(native)
		if (build === rasterProof) {
			expect(native).toContain("[1 0 0 1 16 -38] 120 80 0 Xh")
			expect(native).toContain("[0 1 -1 0 174 -138] 120 80 0 Xh")
			expect(native.match(/%%BeginData: 28804/gu)).toHaveLength(2)
		} else {
			expect(native).toContain("8 3 1 17 1 0 4 4 0 0")
			const payload = Buffer.from(
				native.split("XI\r\n")[1]!.split("%%EndData")[0]!,
				"latin1",
			)
			expect(payload).toHaveLength(48 * 24 * 4)
			expect(Array.from(payload.subarray(0, 3))).toEqual([10, 120, 120])
			expect(payload[48 * 24 * 3]).toBe(255)
			expect(payload[48 * 24 * 3 + 16]).toBe(128)
			expect(payload.at(-1)).toBe(0)
		}
	}
})

// Both paths serialize and validate the 3.46 MB CRPC6 profile. Allow for
// instrumented runners as in the other full-profile print tests.
it("retains CMYK image channels and a matching document output profile", async () => {
	const profile = readFileSync(
		new URL(
			"../public/fixtures/print-images/CGATS21_CRPC6.icc",
			import.meta.url,
		),
	)
	const pdf = createPdfDocument({
		outputIntent: { identifier: "CRPC6", profile },
	})
	const data = new Uint8Array([255, 0, 0, 0, 0, 128, 0, 100])
	const image = pdf.image({
		width: 2,
		height: 1,
		data,
		destinationProfile: profile,
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 40, 30),
			content: [pdf.placeImage({ image, at: [0, 0], width: 40, height: 20 })],
		}),
	)
	for (const source of [pdf, parsePdf(pdf.serialize())]) {
		const { native } = extract(
			serializePdf(await withIllustratorEditing(source)),
		)
		expect(native).toContain("/DeviceCMYK XN")
		expect(native).toContain(
			"XI\r\n" + Buffer.from(data).toString("latin1") + "%%EndData",
		)
	}
}, 30_000)

it("keeps unpainted masks after the art in the native clipping group", async () => {
	const { clippedProof } =
		await import("../../examples/illustrator-coverage.ts")
	const pdf = clippedProof()
	const { native } = extract(serializePdf(await withIllustratorEditing(pdf)))
	expect(native.match(/^q$/gmu)).toHaveLength(2)
	expect(native.match(/h\rW\rn\rQ\r/gu)).toHaveLength(2)
	expect(native).toContain("22 -106 m\r122 -106 L\r122 -48 L\r22 -48 L")
	const parsed = extract(
		serializePdf(await withIllustratorEditing(parsePdf(pdf.serialize()))),
	).native
	expect(parsed.match(/h\rW\rn\rQ\r/gu)).toHaveLength(6)
})

it("preserves named RGB path tints but rejects nonlinear tints and mode zero overprint", async () => {
	const { separation, spot, cmyk } = await import("../../src/index.ts")
	const ink = (exponent: number) =>
		spot(
			separation("Harbor", {
				type: "exponential",
				zero: rgb(1, 1, 1),
				full: rgb(0.2, 0.4, 0.6),
				exponent,
			}),
			0.25,
		)
	for (const [fill, reason] of [
		[ink(1), null],
		[ink(2), /linear/u],
		[cmyk(1, 0, 0, 0), /overprint mode 1/u],
	] as const) {
		const pdf = createPdfDocument()
		pdf.setPages(
			pdf.page({
				mediaBox: rectangle(0, 0, 80, 80),
				content: [
					pdf.rectangle({
						at: [2, 2],
						width: 60,
						height: 60,
						fill,
						stroke: { color: fill, width: 2 },
						...(fill.space === "DeviceCMYK"
							? {
									paintState: {
										overprintMode: 0 as const,
										fillOverprint: true,
										strokeOverprint: false,
									},
								}
							: {}),
					}),
				],
			}),
		)
		for (const source of [pdf, parsePdf(pdf.serialize())]) {
			if (reason)
				await expect(withIllustratorEditing(source)).rejects.toThrow(reason)
			else {
				const { native } = extract(
					serializePdf(await withIllustratorEditing(source)),
				)
				expect(native).toContain("%AI9_ColorModel: 1")
				expect(native).toContain("0.2 0.4 0.6 (Harbor) 0.75 1 Xx")
				expect(native).toContain("0.2 0.4 0.6 (Harbor) 0.75 1 XX")
			}
		}
	}
})

it("preserves an empty paragraph only with known hard breaks", async () => {
	const pdf = createPdfDocument()
	const frame = {
		flow: "fixed" as const,
		width: 74,
		height: 70,
		firstBaseline: 10,
	}
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 80, 80),
			content: [
				pdf.text({
					font: pdf.standardFont("Helvetica"),
					size: 10,
					at: [2, 65],
					lines: ["A", "", "B"],
					leading: 14,
					frame,
				}),
			],
		}),
	)
	const parsed = parsePdf(pdf.serialize())
	for (const source of [pdf, parsed]) {
		const { native } = extract(
			serializePdf(
				await withIllustratorEditing(source, { areaText: () => frame }),
			),
		)
		expect(engine(native)).toContain(
			Buffer.from("A\r\rB\r", "utf16le").swap16().toString("latin1"),
		)
	}
	await expect(
		withIllustratorEditing(parsed, {
			areaText: () => ({ ...frame, flow: "reflow" }),
		}),
	).rejects.toThrow(/blank lines/u)
})

function styleRef(n: number) {
	return (
		"/CAITextPaint /5 (" +
		Buffer.from("\uFEFFAnon " + n, "utf16le")
			.swap16()
			.toString("latin1") +
		")"
	)
}

it("links the live character paint to a named tint independently of fill overprint", async () => {
	for (const named of [false, true])
		for (const overprint of [false, true]) {
			const pdf = inkLabel(named, overprint)
			const art = artworkFromPdf(pdf)
			expect(() => serializeIllustratorScript(art)).toThrow(/Print artwork/u)
			const edited = await withIllustratorEditing(pdf)
			const { plates } = await renderPdfPlateCoverage(
				selectPdfOptionalContent(edited, { baseState: "ON" }),
				{ resolution: 144 },
			)
			expect(
				plates
					.map((p) => [
						p.name,
						255 - p.pages[0]!.samples.reduce((v, x) => Math.min(v, x), 255),
					])
					.filter(([, n]) => n),
			).toEqual([named ? ["Sea Glass", 102] : ["Black", 255]])
			for (const file of [
				edited,
				await browserEditing(pdf),
				await withIllustratorEditing(parsePdf(pdf.serialize())),
				compileIllustratorPdf(art),
			]) {
				const { native } = extract(serializePdf(file))
				expect(native).toContain("%AI9_ColorModel: 2")
				const data = engine(native)
				expect(data.includes("/59 true")).toBe(overprint)
				expect(data.includes("/CAITextPaint")).toBe(named)
				if (named) {
					expect(native).toContain(
						"(Anon 1) /Name ,\r/SimpleStyle :\r0 O\r1 0 0.4 0 (Sea Glass) 0.6 x",
					)
					expect(data).toContain(
						styleRef(1) + " /0 << /0 2 /1 [ 1.0 0.4 0.0 0.16 0.0 ]",
					)
				} else {
					expect(native).not.toContain("%AI9_BeginArtStyles")
					expect(data).toContain(
						"/SimplePaint /0 << /0 2 /1 [ 1.0 0.0 0.0 0.0 1.0 ]",
					)
				}
			}
		}
})

it("writes the T101 first-edit default once in the named paragraph style for area text", async () => {
	const area = { areaText: () => inkFrame }
	for (const pdf of [blackParagraph(), inkParagraph()]) {
		for (const source of [pdf, parsePdf(pdf.serialize())]) {
			for (const doc of [
				await withIllustratorEditing(source, area),
				await browserEditing(source, area),
				compileIllustratorPdf(artworkFromPdf(source, area)),
			]) {
				checkStyle(serializePdf(doc), true)
			}
		}
	}
	checkStyle(serializePdf(await withIllustratorEditing(typeProof())), true)
	checkStyle(serializePdf(compileIllustratorPdf(editableCoastalGarden)), true)
	checkStyle(
		serializePdf(await withIllustratorEditing(inkLabel(false, false))),
		false,
	)

	function checkStyle(bytes: Uint8Array, areaText: boolean) {
		const data = engine(extract(bytes).native)
		// /6 is the paragraph-style resource. Stop before /8 (frame geometry)
		// to distinguish it from the document defaults and paragraph runs.
		const style = data.slice(
			data.indexOf("/6 << /0 [ << /0 << /97 ("),
			data.indexOf("/8 << /0 [ << /0 << /97 ("),
		)
		expect(style.replaceAll("\0", "")).toContain("[Normal Paragraph Style]")
		expect(style).toContain(
			areaText ? "/9 false /29 false /33 0 /35 0" : "/9 false /33 0 /35 0",
		)
		expect(data.match(/\/29 false/gu) ?? []).toHaveLength(areaText ? 1 : 0)
	}
})

it("reuses two named tint styles across one story and resets overprint on the next run", async () => {
	const pdf = inkParagraph()
	const options = { areaText: () => inkFrame }
	for (const source of [pdf, parsePdf(pdf.serialize())]) {
		const art = artworkFromPdf(source, options)
		const rebuilt = compileIllustratorPdf(art)
		for (const file of [
			await withIllustratorEditing(source, options),
			rebuilt,
		]) {
			const { native } = extract(serializePdf(file))
			expect(native.match(/\/KnownStyle :/gu)).toHaveLength(2)
			const data = engine(native)
			expect(data.split(styleRef(1))).toHaveLength(3)
			expect(data.split(styleRef(2))).toHaveLength(2)
			expect(data).toContain("/1 [ 1.0 0.8 0.0 0.32 0.0 ]")
			expect(data.match(/\/59 true/gu)).toHaveLength(1)
		}
		const frame = artworkFromPdf(parsePdf(serializePdf(rebuilt)), options)
			.layers[0]!.items[0]!
		if (frame.kind !== "areaText") throw new Error("Expected a single frame")
		expect(
			frame.runs?.map((r) => [
				r.fill.space === "Separation" ? r.fill.tint : null,
				!!r.paintState?.fillOverprint,
			]),
		).toEqual([
			[null, false],
			[0.4, false],
			[0.8, false],
			[null, true],
			[null, false],
			[0.4, false],
		])
	}
})

it("rejects unsupported text ink transforms and overprint combinations", async () => {
	const black = cmyk(0, 0, 0, 1)
	const ink = (rgbInk: boolean, exponent: number) =>
		spot(
			separation("Harbor", {
				type: "exponential",
				zero: rgbInk ? rgb(0, 0, 0) : cmyk(0, 0, 0, 0),
				full: rgbInk ? rgb(0, 1, 1) : black,
				exponent,
			}),
			0.4,
		)
	for (const [fill, overprintMode] of [
		[ink(false, 2), 1],
		[ink(true, 1), 1],
		[black, 0],
		[rgb(0, 0, 0), 1],
	] as const) {
		const pdf = createPdfDocument()
		const label = pdf.text({
			at: [2, 20],
			text: "Ink",
			size: 12,
			font: pdf.standardFont("Helvetica"),
			fill,
			paintState: {
				fillOverprint: fill.space !== "Separation",
				strokeOverprint: false,
				overprintMode,
			},
		})
		pdf.setPages(
			pdf.page({ mediaBox: rectangle(0, 0, 80, 80), content: [label] }),
		)
		for (const source of [pdf, parsePdf(pdf.serialize())])
			await expect(withIllustratorEditing(source)).rejects.toThrow(
				/linear paper-to-CMYK|mode 1 overprint/u,
			)
	}
})

it("keeps adjacent black runs distinct when only overprint changes", async () => {
	const pdf = createPdfDocument()
	const label = pdf.text((t) =>
		t
			.font(pdf.standardFont("Helvetica"), 18)
			.moveText(4, 20)
			.fillColor(cmyk(0, 0, 0, 1))
			.paintState({
				fillOverprint: true,
				strokeOverprint: true,
				overprintMode: 1,
			})
			.show("Over ")
			.paintState({
				fillOverprint: false,
				strokeOverprint: false,
				overprintMode: 1,
			})
			.show("Plain"),
	)
	pdf.setPages(
		pdf.page({ mediaBox: rectangle(0, 0, 180, 60), content: [label] }),
	)
	for (const source of [pdf, parsePdf(pdf.serialize())]) {
		const rebuilt = compileIllustratorPdf(artworkFromPdf(source))
		const item = artworkFromPdf(parsePdf(serializePdf(rebuilt))).layers[0]!
			.items[0]!
		if (item.kind !== "pointText") throw new Error("Expected a label")
		expect(
			item.runs?.map((r) => [r.length, !!r.paintState?.fillOverprint]),
		).toEqual([
			[5, true],
			[5, false],
		])
		const data = engine(extract(serializePdf(rebuilt)).native)
		expect(data.match(/\/59 true/gu)).toHaveLength(1)
	}
})

it("rejects mode zero overprint for both spot and process text strokes", async () => {
	const black = cmyk(0, 0, 0, 1)
	const ink = separation("Harbor", {
		type: "exponential",
		zero: cmyk(0, 0, 0, 0),
		full: black,
		exponent: 1,
	})
	for (const named of [true, false]) {
		const pdf = createPdfDocument()
		const label = pdf.text((t) => {
			t.font(pdf.standardFont("Helvetica"), 18).moveText(4, 20).renderingMode(1)
			if (named) t.spotStroke(ink, 0.5)
			else t.strokeColor(black)
			t.paintState({
				fillOverprint: false,
				strokeOverprint: true,
				overprintMode: 0,
			})
			t.show("Stroke")
		})
		pdf.setPages(
			pdf.page({ mediaBox: rectangle(0, 0, 180, 60), content: [label] }),
		)
		for (const source of [pdf, parsePdf(pdf.serialize())])
			await expect(withIllustratorEditing(source)).rejects.toThrow(
				/mode 1 overprint/u,
			)
	}
})

it("writes live process text stroke widths and resets the last run to one point", async () => {
	for (const [pdf, widths, filled] of [
		[strokeLabel(1), ["1.0"], true],
		[strokeLabel(1, false), ["1.0"], false],
		[strokeLabel(2, false), ["2.0"], false],
		[strokeRuns(), ["0.5", "2.0", "1.0"], false],
	] as const) {
		for (const source of [pdf, parsePdf(pdf.serialize())]) {
			const art = artworkFromPdf(source)
			for (const doc of [
				await withIllustratorEditing(source),
				compileIllustratorPdf(art),
				await browserEditing(source),
			]) {
				const { native } = extract(serializePdf(doc))
				const data = engine(native)
				expect(
					Array.from(data.matchAll(/\/63 ([\d.]+)/gu), (m) => m[1]),
				).toEqual(widths)
				expect(data.match(/\/57 true/gu)).toHaveLength(widths.length)
				expect(data).toContain(
					"/56 " +
						filled +
						" /57 true /54 << /99 /SimplePaint /0 << /0 2 /1 [ 1.0 0.0 1.0 0.0 0.0 ]",
				)
				const item = artworkFromPdf(parsePdf(serializePdf(doc))).layers[0]!
					.items[0]!
				if (item.kind !== "pointText") throw new Error("Expected a point label")
				expect(
					(item.runs ?? [item]).map((run) => run.strokeWidth ?? 1),
				).toEqual(widths.map(Number))
			}
		}
	}
})

it("preserves the named plate amounts while rejecting a nonlinear alternate for editable output", async () => {
	const linear = tintSteps(1),
		curve = tintSteps(2)
	const bytes = (pdf: typeof linear) =>
		Buffer.from(pdf.serialize()).toString("latin1")
	expect(bytes(linear).replace("/N 1 ", "/N 2 ")).toBe(bytes(curve))
	for (const pdf of [linear, curve]) {
		const parsed = parsePdf(pdf.serialize())
		expect(validatePdf(parsed)).toEqual([])
		const { plates } = await renderPdfPlateCoverage(parsed, { resolution: 72 })
		const page = plates.find((p) => p.name === "Sea Glass")!.pages[0]!
		expect(
			[50, 150, 250].map((x) => 255 - page.samples[page.width * 50 + x]!),
		).toEqual([102, 204, 255])
		for (const source of [pdf, parsed]) {
			if (pdf === curve)
				await expect(withIllustratorEditing(source)).rejects.toThrow(
					/linear paper-to-process/u,
				)
			else expect(validatePdf(await withIllustratorEditing(source))).toEqual([])
		}
	}
})

it("separates character stroke ink, tinted alternate, visibility and both overprint flags", async () => {
	for (const [name, pdf] of characterInks()) {
		// The requested B=173/255 gives 0.87137 when tinted. T99/T100
		// themselves stored a slightly different B endpoint and fallback.
		const rgbAlternate = name.includes("rgb")
		const hasFill = name !== "M127-spot-only"
		const hasStroke = name !== "M129-rgb-fill"
		const spotInk = name !== "M125-process-overprint"
		const both = name === "M128-both-overprint"
		const overprint = name.endsWith("overprint")
		for (const source of [pdf, parsePdf(pdf.serialize())]) {
			const art = artworkFromPdf(source)
			for (const file of [
				await withIllustratorEditing(source),
				compileIllustratorPdf(art),
				await browserEditing(source),
			]) {
				const { native } = extract(serializePdf(file))
				expect(native).toContain("%AI9_ColorModel: 2")
				const data = engine(native)
				expect(data.includes("/59 true")).toBe(both)
				expect(data.includes("/60 true")).toBe(overprint)
				expect(data.includes("/57 true")).toBe(hasStroke)
				expect(data.includes("/56 false")).toBe(!hasFill)
				if (spotInk) {
					expect(data).toContain(
						(hasStroke ? "/54" : "/53") + " << /99 " + styleRef(1),
					)
					expect(data).toContain(
						rgbAlternate
							? "/0 1 /1 [ 1.0 0.6 0.86667 0.87137 ]"
							: "/0 2 /1 [ 1.0 0.4 0.0 0.16 0.0 ]",
					)
					expect(native).toContain(
						rgbAlternate ? "(Sea Glass) 0.6 1 Xx" : "(Sea Glass) 0.6 x",
					)
				} else expect(data).not.toContain("/CAITextPaint")
				// Inspect the public page independently of the embedded text engine.
				const item = artworkFromPdf(parsePdf(serializePdf(file))).layers[0]!
					.items[0]!
				if (item.kind !== "pointText") throw new Error("Expected Coast")
				expect(item.renderingMode ?? 0).toBe(hasStroke ? (hasFill ? 2 : 1) : 0)
				expect(!!item.paintState?.strokeOverprint).toBe(overprint)
				expect(!!item.paintState?.fillOverprint).toBe(both)
				if (spotInk)
					expect(hasStroke ? item.strokeColor : item.fill).toMatchObject({
						space: "Separation",
						tint: 0.4,
						ink: {
							name: "Sea Glass",
							tintTransform: {
								full: { space: rgbAlternate ? "DeviceRGB" : "DeviceCMYK" },
							},
						},
					})
			}
		}
	}
})

it("keeps one style for a shared fill and stroke ink while toggling per-run overprint", async () => {
	const pdf = createPdfDocument()
	const ink = separation("Tide (blue)", {
		type: "exponential",
		zero: cmyk(0, 0, 0, 0),
		full: cmyk(1, 0, 0.4, 0),
		exponent: 1,
	})
	const state = {
		fillOverprint: false,
		strokeOverprint: true,
		overprintMode: 1,
	} as const
	const label = pdf.text((t) =>
		t
			.font(pdf.standardFont("Helvetica"), 20)
			.moveText(4, 22)
			.spotFill(ink, 0.4)
			.spotStroke(ink, 0.4)
			.renderingMode(2)
			.paintState(state)
			.show("Over ")
			.paintState({ ...state, strokeOverprint: false })
			.show("Plain"),
	)
	pdf.setPages(
		pdf.page({ mediaBox: rectangle(0, 0, 200, 80), content: [label] }),
	)
	for (const source of [pdf, parsePdf(pdf.serialize())]) {
		const rebuilt = compileIllustratorPdf(artworkFromPdf(source))
		const { native } = extract(serializePdf(rebuilt))
		expect(native.match(/\/KnownStyle :/gu)).toHaveLength(1)
		expect(native).toContain("(Tide \\(blue\\)) 0.6 x")
		const data = engine(native)
		expect(data.split(styleRef(1))).toHaveLength(5)
		expect(data.match(/\/60 true/gu)).toHaveLength(1)
		const item = artworkFromPdf(parsePdf(serializePdf(rebuilt))).layers[0]!
			.items[0]!
		if (item.kind !== "pointText") throw new Error("Expected a point label")
		expect(item.runs?.map((r) => !!r.paintState?.strokeOverprint)).toEqual([
			true,
			false,
		])
	}
})

it("keeps glyph transforms independent of the pen for live, parsed and regenerated stories", async () => {
	for (const [, kind] of strokeTransforms) {
		const pdf = strokeTransform(kind)
		for (const source of [pdf, parsePdf(pdf.serialize())]) {
			const art = artworkFromPdf(source)
			for (const doc of [
				await withIllustratorEditing(source),
				compileIllustratorPdf(art),
				await browserEditing(source),
			]) {
				const bytes = serializePdf(doc)
				const data = engine(extract(bytes).native)
				const items = artworkFromPdf(parsePdf(bytes)).layers[0]!.items
				const widths = Array.from(data.matchAll(/\/63 ([0-9.]+)/gu), (m) =>
					Number(m[1]),
				)
				expect(widths).toEqual(
					kind === "scale"
						? [1, 1, 2]
						: kind === "rotation"
							? [1, 1]
							: [1, 1, 1],
				)
				if (kind === "rotation") {
					expect(items).toMatchObject([
						{ size: 24, at: [55, 32], transform: [0, 1, -1, 0] },
						{ size: 24, at: [110, 32], transform: [0.8, 0.6, -0.6, 0.8] },
					])
					expect(data).toContain("/2 [ 0.0 -1.0 1.0 0.0 ")
					expect(data).toContain("/2 [ 0.8 -0.6 0.6 0.8 ")
				} else if (kind === "scale") {
					expect(items).toMatchObject([
						{ size: 32, at: [24, 132] },
						{ size: 32, at: [24, 80] },
						{ size: 32, at: [24, 28], strokeWidth: 2 },
					])
					expect(
						data.match(/\/1 32\.0 \/4 false/gu)?.length,
					).toBeGreaterThanOrEqual(3)
				} else if (kind === "width") {
					expect(items).toMatchObject([
						{ horizontalScale: 75 },
						{ size: 32 },
						{ horizontalScale: 125 },
					])
					expect(data).toContain("/6 0.75")
					expect(data).toContain("/6 1.25")
				} else {
					const first = items[0]!
					if (first.kind !== "pointText")
						throw new Error("Expected a point label")
					expect(first.runs?.map((r) => r.strokeCap ?? "butt")).toEqual([
						"round",
						"square",
						"butt",
					])
					expect(data).toContain("/61 1 /63 1.0")
					expect(data).toContain("/61 2 /63 1.0")
				}
			}
		}
	}
})

it("rejects distortion in text matrices even when only a later run has a stroke", async () => {
	for (const [a, c, d, width] of [
		[2, 0, 0.5, 100],
		[1, 0.25, 1, 100],
		[1, 0, 1, 75.0001],
	] as const) {
		const pdf = createPdfDocument()
		const label = pdf.text((t) =>
			t
				.font(pdf.standardFont("Helvetica"), 12)
				.setTextMatrix(a, 0, c, d, 20, 30)
				.show("A")
				.horizontalScale(width)
				.renderingMode(1)
				.show("B"),
		)
		pdf.setPages(
			pdf.page({ mediaBox: rectangle(0, 0, 120, 60), content: [label] }),
		)
		for (const source of [pdf, parsePdf(pdf.serialize())])
			await expect(withIllustratorEditing(source)).rejects.toThrow(
				width === 100 ? /rotation or reflection/u : /scale factor/u,
			)
	}
})

it("translates a compound path and its Bézier handles onto the shorter second artboard", () => {
	const art: ArtworkDocument = {
		artboards: [
			{ name: "West", width: 100, height: 120 },
			{ name: "East", width: 80, height: 60 },
		],
		layers: [
			{
				name: "Art",
				items: [
					{
						artboard: 1,
						kind: "path",
						closed: true,
						fill: rgb(0, 0.5, 0),
						fillRule: "evenodd",
						points: [
							{ at: [5, 10], outgoing: [10, 40] },
							{ at: [60, 10], incoming: [55, 40] },
						],
						subpaths: [
							{
								closed: true,
								points: [{ at: [20, 15] }, { at: [40, 15] }, { at: [30, 22] }],
							},
						],
					},
				],
			},
		],
	}
	const bytes = serializePdf(compileIllustratorPdf(art))
	// Public path coordinates stay local. Native coordinates include West plus
	// the 36 pt gutter, with Y measured from the top of East.
	const { native } = extract(bytes)
	expect(native).toContain(
		"*u\r141 -50 m\r146 -20 191 -20 196 -50 C\r141 -50 L\rf\r156 -45 m\r176 -45 L\r166 -38 L\r156 -45 L\rf\r*U",
	)
	expect(artworkFromPdf(parsePdf(bytes)).layers[0]!.items).toMatchObject(
		art.layers[0]!.items,
	)
})

it("checks the full wrapped canvas including the gap between rows", () => {
	const layout = (height: number) =>
		compileIllustratorPdf({
			artboards: [
				{ name: "Top", width: 10000, height: 8000 },
				{ name: "Bottom", width: 10000, height },
			],
			layers: [{ name: "Art", items: [] }],
		})
	checkOpeningView(extract(serializePdf(layout(8346))).native, 10000, 16382)
	expect(() => layout(8347)).toThrow(/exceed the Illustrator canvas/u)
})

it("keeps embedded images and styled text out of the JSX target, including in groups", () => {
	const image = artworkFromPdf(alphaProof())
	expect(() => serializeIllustratorScript(image)).toThrow(/Embedded images/u)
	const label = {
		kind: "pointText",
		font: "ArialMT",
		text: "A",
		at: [1, 10],
		size: 8,
		fill: rgb(0, 0, 0),
	} as const
	for (const style of [
		{ rise: 2 },
		{ wordSpacing: 1 },
		{ horizontalScale: 75 },
		{ characterSpacing: 0.2 },
	]) {
		expect(() =>
			serializeIllustratorScript({
				artboards: [{ name: "Board", width: 50, height: 40 }],
				layers: [
					{
						name: "Text",
						items: [{ kind: "group", items: [{ ...label, ...style }] }],
					},
				],
			}),
		).toThrow(/Advanced text styles/u)
	}
})

it("rejects per-image rendering intent in both live and parsed PDFs", async () => {
	const pdf = createPdfDocument()
	const image = pdf.rgbImage({
		width: 1,
		height: 1,
		data: Uint8Array.of(20, 40, 60),
		sourceProfile: readFileSync(
			new URL(
				"../public/fixtures/print-images/DisplayP3-v4.icc",
				import.meta.url,
			),
		),
		renderingIntent: "perceptual",
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 50, 50),
			content: [pdf.placeImage({ image, at: [1, 1], width: 10, height: 10 })],
		}),
	)
	await expect(withIllustratorEditing(pdf)).rejects.toThrow(/image intent/u)
	await expect(
		withIllustratorEditing(parsePdf(pdf.serialize())),
	).rejects.toThrow(/image attributes/u)
})

it("changes only the public substitute across point, run and area text", async () => {
	const options = { fonts: { DejaVuSans: "Courier" } } as const
	const bytes = serializePdf(compileIllustratorPdf(fontProof, options))
	const times = serializePdf(
		await compileIllustratorPdfAsync(fontProof, {
			fonts: { DejaVuSans: "Times-Roman" },
		}),
	)
	const { native } = extract(bytes)
	expect(extract(times).native).toBe(native)
	expect(native).toContain("%%DocumentFonts: DejaVuSans Arial-BoldMT\r")
	expect(native).toContain("%%DocumentNeededFonts: DejaVuSans Arial-BoldMT\r")
	const data = engine(native)
	expect(data.match(/\/CoolTypeFont/gu)).toHaveLength(2)
	for (const name of ["DejaVuSans", "Arial-BoldMT"])
		expect(data).toContain(
			Buffer.from(name, "utf16le").swap16().toString("latin1"),
		)
	expect(
		[...data.matchAll(/\/5 0 \/6 << \/0 (\d+) \/1 (\d+)\.0/gu)].map(
			([, font, size]) => [font, size],
		),
	).toEqual([
		["0", "34"],
		["0", "18"],
		["1", "18"],
		["0", "18"],
		["0", "16"],
	])
	for (const [file, face] of [
		[bytes, "Courier"],
		[times, "Times-Roman"],
	] as const) {
		const contents = Buffer.from(file).toString("latin1")
		expect(contents.match(/\/BaseFont \/[^\s/]+/gu)).toEqual([
			"/BaseFont /" + face,
			"/BaseFont /Helvetica-Bold",
		])
		expect(contents).not.toContain("DejaVuSans")
	}
})

it("deduplicates installed aliases unless explicitly bound and keeps distinct faces with one PDF substitute", () => {
	const label = {
		kind: "pointText",
		at: [5, 20],
		size: 12,
		fill: rgb(0, 0, 0),
		text: "A",
	} as const
	const art = {
		...fontProof,
		layers: [
			{
				name: "Type",
				items: ["Helvetica", "ArialMT", "Book-Regular", "Book-Bold"].map(
					(font, i) => ({ ...label, font, at: [5 + i * 25, 20] as const }),
				),
			},
		],
	}
	const fonts = {
		"Book-Regular": "Helvetica",
		"Book-Bold": "Helvetica",
	} as const
	const file = serializePdf(compileIllustratorPdf(art, { fonts }))
	expect(
		Buffer.from(file)
			.toString("latin1")
			.match(/\/BaseFont \/Helvetica\b/gu),
	).toHaveLength(1)
	expect(extract(file).native).toContain(
		"%%DocumentFonts: ArialMT Book-Regular Book-Bold\r",
	)
	const exact = compileIllustratorPdf(art, {
		fonts: { ...fonts, Helvetica: "Courier", ArialMT: "Times-Roman" },
	})
	expect(extract(serializePdf(exact)).native).toContain(
		"%%DocumentFonts: Helvetica ArialMT Book-Regular Book-Bold\r",
	)
})
