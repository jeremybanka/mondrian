import { readFileSync } from "node:fs"
import { expect, it } from "vite-plus/test"
import {
	createPdfDocument,
	parsePdf,
	rgb,
	serializePdf,
	validatePdf,
} from "mondrian.pdf"
import {
	type ArtworkDocument,
	type ArtworkItem,
	compileArtworkPdf,
	compileIllustratorPdf,
	compileIllustratorPdfAsync,
	loadIllustratorFont,
	withIllustratorEditing,
	serializeIllustratorScript,
} from "mondrian.pdf/illustrator"
import { readPdf } from "mondrian.pdf/testing"

const ink = rgb(0.1, 0.2, 0.3)
const copy = {
	kind: "areaText",
	at: [20, 90],
	width: 135,
	height: 60,
	firstBaseline: 12,
	font: "Helvetica",
	size: 12,
	leading: 16,
	fill: ink,
	lines: ["Café terrace", "and seaward border"],
	flow: "reflow",
} as const

function artwork(
	...items: ArtworkDocument["layers"][number]["items"]
): ArtworkDocument {
	return {
		artboards: [
			{ name: "Front", width: 200, height: 120 },
			{ name: "Back", width: 160, height: 140 },
		],
		layers: [
			{
				name: "Drawing",
				visible: false,
				locked: true,
				items: [
					{
						kind: "group",
						artboard: 1,
						items: [
							{
								kind: "path",
								points: [
									{ at: [1, 2], incoming: [0, 1] },
									{ at: [7, 8], incoming: [3, 4], outgoing: [5, 6] },
								],
								closed: true,
								fill: ink,
								stroke: { color: ink, width: 2, cap: "square" },
							},
						],
					},
				],
			},
			{ name: "Copy", items },
		],
	}
}

it("compiles each artboard with ordered optional content, complete lines and closing handles", async () => {
	const document = artwork(copy, {
		kind: "pointText",
		at: [10, 30],
		font: "Helvetica",
		size: 10,
		text: "Back",
		fill: ink,
		artboard: 1,
	})
	const bytes = serializePdf(compileArtworkPdf(document))
	expect(serializePdf(compileArtworkPdf(document))).toEqual(bytes)
	expect(validatePdf(parsePdf(bytes))).toEqual([])
	const pages = (await readPdf(bytes)).pages
	expect(pages).toHaveLength(2)
	expect(pages[0]!.text.trim().split(/\r?\n/u)).toEqual(copy.lines)
	expect(pages[1]!.text.trim()).toBe("Back")
	const source = Buffer.from(bytes).toString("latin1")
	expect(source).toContain("/MediaBox [0 0 200 120]")
	expect(source).toContain("/MediaBox [0 0 160 140]")
	expect(source).toMatch(
		/\/OCGs \[(\d+ 0 R) (\d+ 0 R)\].*\/OFF \[\1\] \/Order \[\2 \1\]/u,
	)
	expect(source).toContain("2 J\n1 2 m\n1 2 3 4 7 8 c\n5 6 0 1 1 2 c\nh\nB")
	expect(source).toContain(
		"16 TL\n(Caf\\351 terrace) Tj\nT*\n(and seaward border) Tj",
	)
})

it("keeps Illustrator fonts and Unicode independent of PDF font and encoding limits", () => {
	const document = artwork({ ...copy, font: "CustomSans" })
	expect(() => compileArtworkPdf(document)).toThrow(/CustomSans/u)
	expect(
		serializePdf(
			compileArtworkPdf(document, { fonts: { CustomSans: "Courier" } }),
		),
	).toBeInstanceOf(Uint8Array)
	const unicode = artwork({ ...copy, lines: ["🌱"] })
	expect(serializeIllustratorScript(unicode)).toContain("\\ud83c\\udf31")
	expect(() => compileArtworkPdf(unicode)).toThrow(/WinAnsi/u)
	expect(() =>
		serializeIllustratorScript(document, { fallbackFonts: [" "] }),
	).toThrow(/font/u)
})

it("serializes only artwork fields and ignores object insertion order", () => {
	const document = artwork(copy)
	const annotated = {
		layers: document.layers,
		artboards: document.artboards,
		internalNotes: "omit me",
	}
	expect(serializeIllustratorScript(annotated)).toBe(
		serializeIllustratorScript(document),
	)
	const altered = { ...document, toJSON: () => ({ layers: [] }) }
	expect(() => serializeIllustratorScript(altered)).toThrow(/artboards/u)
})

it("defaults to butt caps and uses the endpoint for a missing incoming handle", () => {
	const document = artwork({
		kind: "path",
		closed: false,
		points: [{ at: [0, 0], outgoing: [5, 10] }, { at: [10, 0] }],
		stroke: { color: ink, width: 1 },
	})
	const bytes = serializePdf(compileArtworkPdf(document))
	expect(Buffer.from(bytes).toString("latin1")).toContain(
		"0 J\n0 0 m\n5 10 10 0 10 0 c\nS",
	)
})

it("rejects contradictory geometry and invalid data before producing either output", () => {
	const invalid: [unknown, RegExp][] = [
		[{ ...copy, artboard: 2 }, /artboard/u],
		[{ ...copy, lines: ["two\nlines"] }, /individual text lines/u],
		[{ ...copy, flow: "fixed", fitFallback: true }, /fitFallback/u],
		[{ ...copy, height: 28 }, /height/u],
		[{ ...copy, fill: { space: "DeviceRGB", components: [0, 0, 2] } }, /fill/u],
		[{ kind: "group", items: [{ ...copy, artboard: 1 }] }, /inherits/u],
		[
			{
				kind: "path",
				points: [{ at: [0, 1] }, { at: [1, 2], incoming: [NaN, 0] }],
				closed: false,
				fill: ink,
			},
			/incoming/u,
		],
		[{ kind: "rectangle", at: [0, 0], width: 1, height: 2 }, /fill or stroke/u],
		[{ kind: "other" }, /unsupported/u],
	]
	for (const [item, reason] of invalid) {
		const document = artwork(item as ArtworkItem)
		expect(() => serializeIllustratorScript(document)).toThrow(reason)
		expect(() => compileArtworkPdf(document)).toThrow(reason)
	}
	expect(() =>
		serializeIllustratorScript({ ...artwork(), artboards: [] }),
	).toThrow(/artboards/u)
	expect(() => compileArtworkPdf({ ...artwork(), layers: Array(1) })).toThrow(
		/layers\[0\].name/u,
	)
})

it("rejects invalid graphics operands on the semantic builder", () => {
	const pdf = createPdfDocument()
	expect(() => pdf.graphics((g) => g.curveTo(0, 0, 1, 1, Infinity, 0))).toThrow(
		/finite/u,
	)
	expect(() => pdf.graphics((g) => g.lineCap("invalid" as "butt"))).toThrow(
		/line cap/u,
	)
})

it("offers independent editable PDF output without changing ordinary layered proofs", async () => {
	const document: ArtworkDocument = {
		artboards: [{ name: "Garden", width: 200, height: 120 }],
		layers: [
			{
				name: "Text",
				items: [{ ...copy, name: "Garden note", font: "ArialMT" }],
			},
		],
	}
	const bytes = serializePdf(
		compileIllustratorPdf(document, {
			modified: new Date("2026-12-15T12:00:00Z"),
		}),
	)
	const rewrapped = compileIllustratorPdf({
		...document,
		layers: [
			{
				name: "Text",
				items: [
					{
						...copy,
						name: "Garden note",
						font: "ArialMT",
						lines: ["Café terrace and", "seaward border"],
					},
				],
			},
		],
	})
	expect(rewrapped.id).not.toEqual(compileIllustratorPdf(document).id)
	const source = Buffer.from(bytes).toString("latin1")
	expect(source).toContain("/OCProperties")
	expect(source).toContain("/PieceInfo << /Illustrator")
	expect(source).toContain("/LastModified (D:20261215120000Z)")
	expect((await readPdf(bytes)).pages[0]!.text.trim().split(/\r?\n/u)).toEqual(
		copy.lines,
	)
	expect(serializePdf(compileIllustratorPdf(document))).toEqual(
		serializePdf(
			compileIllustratorPdf({ ...document, layers: [...document.layers] }),
		),
	)
	expect(
		Buffer.from(
			serializePdf(
				compileArtworkPdf(document, { fonts: { ArialMT: "Helvetica" } }),
			),
		).toString("latin1"),
	).not.toContain("/PieceInfo")
})
it("rejects unsupported editable artwork instead of silently flattening it", () => {
	const board = { name: "A", width: 200, height: 120 }
	const frame = { ...copy, font: "ArialMT" }
	const single = (...items: ArtworkItem[]): ArtworkDocument => ({
		artboards: [board],
		layers: [{ name: "Type", items }],
	})
	expect(() =>
		compileIllustratorPdf({
			...single(),
			artboards: [{ ...board, name: "Café" }],
		}),
	).toThrow(/printable ASCII/u)
	expect(() =>
		compileIllustratorPdf({ ...single(), artboards: [board, board] }),
	).not.toThrow()
	expect(() =>
		compileIllustratorPdf(single({ ...frame, flow: "fixed" })),
	).not.toThrow()
	expect(() => compileIllustratorPdf(single(copy))).not.toThrow()
	expect(() =>
		compileIllustratorPdf(single({ ...frame, name: "A\nB" })),
	).toThrow(/name/u)
	expect(() =>
		compileIllustratorPdf(single({ ...frame, name: "Type" })),
	).not.toThrow()
	expect(() =>
		compileIllustratorPdf(single({ ...frame, lines: [""] })),
	).toThrow(/nonempty/u)
})

it("accepts reusable named subsets in public and editable artwork exports", async () => {
	const face = await loadIllustratorFont(
		readFileSync(
			new URL(
				"./fixtures/source-sans/SourceSans3-Regular.ttf",
				import.meta.url,
			),
		),
	)
	expect(face.postscriptName).toBe("SourceSans3-Regular")
	const options = { fonts: { [face.postscriptName]: face } }
	const item = {
		...copy,
		font: face.postscriptName,
		align: "center",
		lines: ["well-\u200bknown"],
	} as const
	const art = artwork(item, { ...item, artboard: 1, lines: ["Café"] })
	const editable = await compileIllustratorPdfAsync(art, options)
	expect(serializePdf(editable)).toEqual(
		serializePdf(compileIllustratorPdf(art, options)),
	)
	for (const pdf of [compileArtworkPdf(art, options), editable]) {
		const file = serializePdf(pdf)
		expect(
			Buffer.from(file)
				.toString("latin1")
				.match(/\/FontFile2 /gu),
		).toHaveLength(1)
		expect((await readPdf(file)).pages.map((p) => p.text)).toEqual([
			"well-known",
			"Café",
		])
	}
})

it("requires explicit PDF bindings for custom PostScript faces on both editable APIs", async () => {
	const art = artwork({ ...copy, font: "ExampleSans-Regular" })
	expect(() => compileIllustratorPdf(art)).toThrow(
		/ExampleSans-Regular.*options\.fonts/u,
	)
	const options = { fonts: { "ExampleSans-Regular": "Helvetica" } } as const
	expect(serializePdf(await compileIllustratorPdfAsync(art, options))).toEqual(
		serializePdf(compileIllustratorPdf(art, options)),
	)
	const label = {
		kind: "pointText",
		at: [10, 40],
		size: 12,
		fill: ink,
		text: "AB",
		font: "RunOnly",
	} as const
	const run = { font: "ArialMT", size: 12, fill: ink, length: 1 }
	expect(() =>
		compileIllustratorPdf(artwork({ ...label, runs: [run, run] })),
	).toThrow(/RunOnly.*options\.fonts/u)
	expect(() =>
		compileIllustratorPdf(
			artwork({
				...label,
				font: "ArialMT",
				runs: [run, { ...run, font: "OtherSans" }],
			}),
		),
	).toThrow(/OtherSans.*options\.fonts/u)
	expect(() =>
		compileIllustratorPdf(artwork({ ...label, font: "ZapfDingbats" })),
	).toThrow(/ZapfDingbats.*encoded PDF literal/u)
	const inherited = Object.create(options.fonts)
	await expect(
		compileIllustratorPdfAsync(art, { fonts: inherited }),
	).rejects.toThrow(/ExampleSans-Regular/u)
	for (const face of ["Symbol", "ZapfDingbats", "Unknown", undefined])
		expect(() =>
			compileIllustratorPdf(art, {
				fonts: { "ExampleSans-Regular": face as "Helvetica" },
			}),
		).toThrow(/WinAnsi.*ExampleSans-Regular/u)
	expect(() =>
		compileIllustratorPdf(artwork({ ...copy, font: "Symbol" }), {
			fonts: { Symbol: "Helvetica" },
		}),
	).toThrow(/Unsupported editable font/u)
	expect(() =>
		compileIllustratorPdf(
			artwork({ ...copy, font: "ExampleSans-Regular", lines: ["🌱"] }),
			options,
		),
	).toThrow(/WinAnsi/u)
})

it("accepts only safe PostScript name tokens in the editable font list", () => {
	const compile = (font: string) =>
		compileIllustratorPdf(artwork({ ...copy, font }), {
			fonts: { [font]: "Helvetica" },
		})
	for (const invalid of [
		..." [](){}<>/%\r\n\té".split("").map((c) => "Bad" + c + "Name"),
		"A".repeat(64),
	])
		expect(() => compile(invalid)).toThrow(/Invalid PostScript font name/u)
	for (const valid of ["A".repeat(63), "__proto__", "constructor"])
		expect(validatePdf(compile(valid))).toEqual([])
})

it("accepts the same native profile option for artwork and existing PDF pages", async () => {
	const documentProfile = readFileSync(
		new URL("./fixtures/mixed-color/sRGB-v2-micro.icc", import.meta.url),
	)
	const art = artwork({ ...copy, font: "ExampleSans-Regular" })
	const options = {
		documentProfile,
		fonts: { "ExampleSans-Regular": "Helvetica" },
	} as const
	const assigned = compileIllustratorPdf(art, options)
	expect(serializePdf(await compileIllustratorPdfAsync(art, options))).toEqual(
		serializePdf(assigned),
	)
	expect(assigned.id).not.toEqual(
		compileIllustratorPdf(art, { fonts: options.fonts }).id,
	)
	const proof = compileArtworkPdf(art, options)
	const editable = await withIllustratorEditing(proof, {
		documentProfile,
		areaText: () => null,
	})
	expect(validatePdf(editable)).toEqual([])
})
