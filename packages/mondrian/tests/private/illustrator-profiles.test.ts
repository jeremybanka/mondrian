// SPDX-License-Identifier: MPL-2.0
import { readFileSync } from "node:fs"
import { expect, it } from "vite-plus/test"
import {
	cmyk,
	createPdfDocument,
	name,
	parsePdf,
	rectangle,
	rgb,
	selectPdfOptionalContent,
	separation,
	serializePdf,
	spot,
	stream,
	validatePdf,
} from "../../src/index.ts"
import {
	artworkFromPdf,
	compileArtworkPdf,
	compileIllustratorPdf,
	withIllustratorEditing,
} from "../../src/illustrator.ts"
import {
	compileIllustratorPdfAsync,
	withIllustratorEditing as browserEditing,
} from "../../src/illustrator-browser.ts"
import { decodeStructureStream } from "../../src/parser/filters.ts"
import { renderPdfPlateCoverage } from "../../src/testing.ts"
import { extract } from "./fixtures/illustrator-native.ts"
import { syntheticCmykProfile } from "./fixtures/source-cmyk-profile.ts"
import {
	fixtureProfile,
	inkSwatches,
	preparedRaster,
	rgbPixel,
} from "../../examples/illustrator-profiles.ts"
import { preparePdfForPrint } from "../../src/print.ts"

// Illustrator stores the document profile as a Binary value in the
// document's NotRecorded dictionary. Decode it independently of the writer.
function checkAssignment(native: string, expected: Uint8Array) {
	const start =
		"%_" +
		expected.length +
		" /Int (AI12 Document Profile Size) ,\r%_/Binary : /ASCII85Decode ,\r"
	const end = "~>\r%_; (AI12 Document Profile Data) ,\r"
	const [before, body] = native.split(start)
	expect(before!.endsWith("%_/Dictionary : /NotRecorded ,\r")).toBe(true)
	const [encoded, after] = body!.split(end)
	expect(after!.includes("%_; /NotRecorded ,\r%_;\r%AI9_EndDocumentData")).toBe(
		true,
	)
	const rows = encoded!.split("\r")
	expect(rows).toHaveLength(Math.ceil(expected.length / 80))
	expect(rows.every((row) => row.startsWith("%") && row.length <= 101)).toBe(
		true,
	)
	const bytes = Buffer.from(rows.map((r) => r.slice(1)).join("") + "~>")
	const profile = decodeStructureStream(
		stream({ Filter: name("ASCII85Decode") }, bytes),
		(v) => (typeof v === "object" && v?.kind === "reference" ? undefined : v),
		0,
	)
	expect(Buffer.from(profile).equals(expected)).toBe(true)
	return before! + after!
}

it("assigns a full CMYK profile across private blocks without converting the process or named plate", async () => {
	const documentProfile = fixtureProfile("crpc6")
	const art = inkSwatches(documentProfile)
	const original = extract(serializePdf(compileIllustratorPdf(art))).native
	expect(original).not.toContain("AI12 Document Profile")
	const doc = compileIllustratorPdf(art, { documentProfile })
	const bytes = serializePdf(doc)
	const { native, blocks } = extract(bytes)
	expect(blocks.length).toBeGreaterThan(1)
	expect(checkAssignment(native, documentProfile)).toBe(original)
	expect(original).toContain("0 O\r0.2 0.4 0.6 0.1 k")
	expect(original).toContain("0 O\r0 1 0.5 0 (TestInk) 0.75 x")
	expect(original).toContain("1 O\r0 1 0.5 0 (TestInk) 0 x")
	const parsed = parsePdf(bytes)
	const restored = artworkFromPdf(parsed)
	expect(documentProfile.equals(restored.outputIntent!.profile)).toBe(true)
	expect(restored.layers[0]!.items).toMatchObject([
		{ fill: cmyk(0.2, 0.4, 0.6, 0.1) },
		{ fill: { space: "Separation", ink: { name: "TestInk" }, tint: 0.25 } },
		{
			fill: { space: "Separation", ink: { name: "TestInk" }, tint: 1 },
			paintState: { fillOverprint: true, overprintMode: 1 },
		},
	])
	const { plates } = await renderPdfPlateCoverage(
		selectPdfOptionalContent(parsed, { baseState: "ON" }),
		{ resolution: 72 },
	)
	expect(
		plates.map(({ name, pages }) => [
			name,
			...[60, 150, 240].map((x) => 255 - pages[0]!.samples[60 * 300 + x]!),
		]),
	).toEqual([
		["Cyan", 51, 0, 0],
		["Magenta", 102, 0, 0],
		["Yellow", 153, 0, 0],
		// The plate stores remaining paper. 90% white rounds to 230 of 255.
		["Black", 25, 0, 0],
		["TestInk", 0, 64, 255],
	])
}, 30000)

it("snapshots RGB assignment before browser compression and preserves the tagged pixel", async () => {
	const documentProfile = fixtureProfile("rgb")
	const art = rgbPixel(documentProfile)
	const original = extract(serializePdf(compileIllustratorPdf(art))).native
	expect(original).not.toContain("AI12 Document Profile")
	const pending = compileIllustratorPdfAsync(art, { documentProfile })
	documentProfile.fill(0)
	const bytes = serializePdf(await pending)
	const { native } = extract(bytes)
	expect(checkAssignment(native, fixtureProfile("rgb"))).toBe(original)
	expect(native).toContain("%AI9_ColorModel: 1")
	expect(native).toContain(
		"XI\r\n" + Buffer.from([16, 136, 149]).toString("latin1") + "%%EndData",
	)
	const restored = artworkFromPdf(parsePdf(bytes))
	expect(restored.blendingSpace).toEqual({
		rgbProfile: Uint8Array.from(fixtureProfile("rgb")),
	})
})

it("attaches the same profile to a builder and a parsed PDF without adding a public output intent", async () => {
	const pdf = createPdfDocument()
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 30, 30),
			content: [
				pdf.rectangle({
					at: [5, 5],
					width: 20,
					height: 20,
					fill: rgb(0.1, 0.2, 0.3),
				}),
			],
		}),
	)
	const original = pdf.serialize()
	const documentProfile = fixtureProfile("rgb")
	for (const source of [pdf, parsePdf(original)]) {
		const before = await withIllustratorEditing(source)
		const after = await browserEditing(source, { documentProfile })
		expect(
			checkAssignment(extract(serializePdf(after)).native, documentProfile),
		).toBe(extract(serializePdf(before)).native)
		expect(artworkFromPdf(after).outputIntent).toBeUndefined()
		expect(artworkFromPdf(after).layers[0]!.items[0]).toMatchObject({
			fill: rgb(0.1, 0.2, 0.3),
		})
	}
	expect(pdf.serialize()).toEqual(original)
})

it("rejects invalid assignments and conflicts even with only one tagged image", async () => {
	const profile = fixtureProfile("rgb")
	const rgbArt = rgbPixel(profile)
	const p3 = readFileSync(
		new URL(
			"../public/fixtures/print-images/DisplayP3-v4.icc",
			import.meta.url,
		),
	)
	const gray = Buffer.from(profile)
	gray.write("GRAY", 16)
	const cmykProfile = syntheticCmykProfile()
	const { artboards, layers } = rgbArt
	for (const [documentProfile, reason] of [
		[new Uint8Array(), /ICC profile/u],
		[gray, /process model/u],
		[cmykProfile, /process model/u],
		[p3, /conflicts/u],
	] as const)
		await expect(
			compileIllustratorPdfAsync({ artboards, layers }, { documentProfile }),
		).rejects.toThrow(reason)
	const pdf = compileArtworkPdf(rgbArt)
	await expect(
		withIllustratorEditing(pdf, { documentProfile: p3 }),
	).rejects.toThrow(/conflicts/u)
	const press = inkSwatches(cmykProfile)
	expect(() =>
		compileIllustratorPdf(press, { documentProfile: profile }),
	).toThrow(/process model/u)
	const different = fixtureProfile("crpc6")
	expect(() =>
		compileIllustratorPdf(press, { documentProfile: different }),
	).toThrow(/conflicts/u)
})

it("does not use assignment to conceal mixed models, nonlinear or tagged alternates, or mode 0", () => {
	const documentProfile = syntheticCmykProfile()
	const { artboards, layers } = inkSwatches(documentProfile)
	const process = layers[0]!.items[0]!
	const box = {
		kind: "rectangle",
		at: [110, 20],
		width: 80,
		height: 80,
	} as const
	const sourceProfile = fixtureProfile("rgb")
	const nonlinear = separation("TestInk", {
		type: "exponential",
		zero: cmyk(0, 0, 0, 0),
		full: cmyk(0, 1, 0.5, 0),
		exponent: 2,
	})
	const tagged = separation("TestInk", {
		type: "exponential",
		zero: rgb(1, 1, 1),
		full: rgb(0, 1, 0.5),
		exponent: 1,
		sourceProfile,
	})
	for (const [item, reason] of [
		[rgbPixel(sourceProfile).layers[0]!.items[0]!, /Mixed RGB/u],
		[{ ...box, fill: rgb(0, 0, 1) }, /Mixed RGB/u],
		[{ ...box, fill: spot(nonlinear, 0.25) }, /linear/u],
		[{ ...box, fill: spot(tagged, 0.25) }, /linear/u],
		[
			{
				...box,
				fill: cmyk(0, 0, 0, 1),
				paintState: {
					overprintMode: 0,
					strokeOverprint: false,
					fillOverprint: true,
				},
			},
			/overprint mode 1/u,
		],
	] as const) {
		const mixed = {
			artboards,
			layers: [{ name: "Inks", items: [process, item] }],
		}
		expect(validatePdf(compileArtworkPdf(mixed))).toEqual([])
		expect(() => compileIllustratorPdf(mixed, { documentProfile })).toThrow(
			reason,
		)
	}
})

it("preserves the process numbers and named tints when explicitly preparing mixed vector paint", async () => {
	const documentProfile = fixtureProfile("crpc6")
	const art = inkSwatches(documentProfile)
	const original = art.layers[0]!.items
	const mixed = compileArtworkPdf({
		...art,
		artboards: [{ name: "Mixed", width: 390, height: 120 }],
		layers: [
			{
				name: "Inks",
				items: [
					...original,
					{
						kind: "rectangle",
						at: [290, 20],
						width: 80,
						height: 80,
						fill: rgb(0.1, 0.8, 0.4),
					},
				],
			},
		],
	})
	const { document } = await preparePdfForPrint(
		selectPdfOptionalContent(mixed, { baseState: "ON" }),
		{
			destinationProfile: documentProfile,
			outputCondition: "Test",
			renderingIntent: "relative-colorimetric",
			objectIntents: "honor",
			blackPointCompensation: true,
			untaggedRgb: "srgb",
			gray: "black-only",
			spots: "preserve",
			processNumbers: "preserve",
			blending: "destination",
		},
	)
	const assigned = await withIllustratorEditing(document, { documentProfile })
	const items = artworkFromPdf(assigned).layers[0]!.items
	expect(items).toMatchObject([
		{ fill: cmyk(0.2, 0.4, 0.6, 0.1) },
		{ fill: { tint: 0.25 } },
		{ fill: { tint: 1 }, paintState: { fillOverprint: true } },
		{ fill: { space: "DeviceCMYK" } },
	])
}, 30000)

it("converts only the tagged raster and keeps a separate native CMYK image alongside process and spot paths", async () => {
	const documentProfile = fixtureProfile("crpc6")
	const art = await preparedRaster(documentProfile)
	const prepared = compileIllustratorPdf(art, { documentProfile })
	const { native } = extract(serializePdf(prepared))
	const samples = Uint8Array.of(200, 44, 74, 44)
	expect(native).toContain("/DeviceCMYK XN")
	expect(native).toContain(
		"XI\r\n" + Buffer.from(samples).toString("latin1") + "%%EndData",
	)
	expect(native).toContain("0 O\r0.2 0.4 0.6 0.1 k")
	expect(native).toContain("0 O\r0 1 0.5 0 (TestInk) 0.75 x")
	expect(native).toContain("1 O\r0 1 0.5 0 (TestInk) 0 x")
	expect(artworkFromPdf(prepared).layers[1]!.items[0]).toMatchObject({
		kind: "image",
		source: { data: samples },
	})
}, 30000)
