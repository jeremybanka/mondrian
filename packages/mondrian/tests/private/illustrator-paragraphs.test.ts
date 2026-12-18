// SPDX-License-Identifier: MPL-2.0
import { expect, it } from "vite-plus/test"
import { PDFDocument, StandardFonts } from "pdf-lib"
import {
	createPdfDocument,
	rgb,
	serializePdf,
	type PdfDocument,
} from "../../src/index.ts"
import { encodeWinAnsi } from "../../src/content.ts"
import { textAdvance } from "../../src/text-layout.ts"
import { compileIllustratorPdfAsync as browserPdf } from "../../src/illustrator-browser.ts"
import {
	compileIllustratorPdf,
	compileIllustratorPdfAsync,
	compileArtworkPdf,
	withIllustratorEditing,
	artworkFromPdf,
	type ArtworkItem,
} from "../../src/illustrator.ts"
import {
	alignmentProof,
	breakProof,
	narrowProof,
	paragraphs,
	runProof,
} from "../../examples/illustrator-paragraphs.ts"
import { extract, engine } from "./fixtures/illustrator-native.ts"

const base = {
	kind: "areaText",
	flow: "reflow",
	at: [20, 70],
	width: 60,
	height: 44,
	firstBaseline: 14,
	leading: 16,
	font: "Helvetica",
	size: 12,
	fill: rgb(0, 0, 0),
	lines: ["well-\u200bknown"],
} as const
function story(text: string) {
	return Buffer.from(text + "\r", "utf16le")
		.swap16()
		.toString("latin1")
}
function data(pdf: PdfDocument) {
	return engine(extract(serializePdf(pdf)).native)
}
function page(pdf: PdfDocument) {
	const stream = pdf.objects.find(
		({ value }) =>
			typeof value === "object" &&
			value?.kind === "stream" &&
			Buffer.from(value.data).includes("BT\n"),
	)!.value
	if (typeof stream !== "object" || stream?.kind !== "stream")
		throw new Error("missing page")
	return Buffer.from(stream.data).toString("latin1")
}

it("compiles #409 on every standard WinAnsi face and paints the same public bytes with or without the opportunity", async () => {
	for (const font of Object.values(StandardFonts)) {
		if (font === "Symbol" || font === "ZapfDingbats") continue
		const control = paragraphs({ ...base, font, lines: ["well-known"] })
		const marked = paragraphs({ ...base, font })
		const plain = await compileIllustratorPdfAsync(control)
		const editable = await compileIllustratorPdfAsync(marked)
		expect(page(editable)).toBe(page(plain))
		expect(page(plain)).toContain("(well-known) Tj")
		expect(data(plain)).toContain(story("well-known"))
		const markedData = data(editable)
		expect(markedData).toContain(story("well-\u200bknown"))
		expect(markedData).toContain("/5 << /0 0 /33 0 /35 0 >> /6 0 >> >> /1 12")
		expect(markedData).toContain(">> >> >> /1 12 >> ] >> /10")
	}
})
it("matches all defined WinAnsi advances without adding pair kerning", async () => {
	const doc = await PDFDocument.create()
	for (const face of Object.values(StandardFonts)) {
		if (face === "Symbol" || face === "ZapfDingbats") continue
		const font = doc.embedStandardFont(face)
		for (const code of font.getCharacterSet()) {
			const c = String.fromCodePoint(code)
			expect(textAdvance(encodeWinAnsi(c), face, 1000)).toBe(
				font.widthOfTextAtSize(c, 1000),
			)
		}
	}
	expect(textAdvance(encodeWinAnsi("AV"), "Helvetica", 10)).toBeCloseTo(13.34)
	expect(() => textAdvance(Uint8Array.of(1), "Courier", 12)).toThrow(
		/undefined WinAnsi/u,
	)
	expect(() => textAdvance(Uint8Array.of(65), "Symbol", 12)).toThrow(
		/WinAnsi font/u,
	)
})
it("sets the T102–T104 paragraph values per story, including every fixed paragraph", async () => {
	const art = alignmentProof()
	const output = compileIllustratorPdf(art)
	expect(data(output).match(/\/5 << \/0 \d \/33 0 \/35 0 >>/gu)).toEqual(
		[0, 2, 1].map((n) => "/5 << /0 " + n + " /33 0 /35 0 >>"),
	)
	expect(data(await browserPdf(art))).toBe(data(output))
	const fixed = compileIllustratorPdf(
		paragraphs({
			...base,
			align: "right",
			flow: "fixed",
			lines: ["well-\u200b", "known"],
		}),
	)
	expect(data(fixed)).toContain(story("well-\u200b\rknown"))
	expect(data(fixed).match(/\/5 << \/0 1 \/33 0 \/35 0 >>/gu)).toHaveLength(2)
	expect(serializePdf(compileIllustratorPdf(paragraphs(base)))).toEqual(
		serializePdf(compileIllustratorPdf(paragraphs({ ...base, align: "left" }))),
	)
})
it("keeps the narrow reference lines centered on one native frame without adding a space or return", async () => {
	const source = narrowProof()
	expect(artworkFromPdf(source).layers[0]!.items).toMatchObject([
		{
			kind: "areaText",
			at: [20, 70],
			align: "center",
			width: 44,
			lines: ["well-\u200b", "known"],
		},
	])
	const doc = await withIllustratorEditing(source)
	expect(page(doc)).toBe(page(source.compile()))
	expect(page(doc)).toContain(
		"9.67 0 Td\n(well-) Tj\nT*\n-5.01 0 Td\n(known) Tj",
	)
	expect(data(doc)).toContain(story("well-\u200bknown"))
	expect(data(doc)).toContain("/5 << /0 2 /33 0 /35 0 >> /6 0 >> >> /1 12")
	const wide = compileIllustratorPdf(breakProof())
	expect(page(wide).match(/\(well-known\) Tj/gu)).toHaveLength(2)
	expect(data(wide)).toContain(story("well-known"))
	expect(data(wide)).toContain(story("well-\u200bknown"))
})
it("measures each styled segment and indexes the next run from the UTF-16 story", () => {
	const output = compileIllustratorPdf(runProof())
	expect(page(output)).toContain(
		"8.668 0 Td\n(well-) Tj\n/F1 12 Tf\n0 0.48 0.52 rg",
	)
	expect(page(output)).toContain("(known) Tj")
	expect(data(output)).toContain(story("well-\u200bknown"))
	expect(data(output).match(/>> >> >> \/1 6 >>/gu)).toHaveLength(2)
	const style = { font: "Custom", fill: base.fill, size: 10 }
	const document = paragraphs({
		...base,
		align: "right",
		transform: [0, 1, -1, 0],
		lines: ["A \u200b", "BC"],
		runs: [
			{
				...style,
				length: 2,
				characterSpacing: 0.5,
				wordSpacing: 1,
				horizontalScale: 50,
			},
			{ ...style, length: 1 },
			{ ...style, length: 2, size: 20 },
		],
	})
	const pdf = compileIllustratorPdf(document, { fonts: { Custom: "Courier" } })
	// (12 pt of glyphs + one 0.5 pt gap + 1 pt word spacing) at 50%, then 24 pt on line two.
	expect(page(pdf)).toContain("0 1 -1 0 20 70 Tm\n16 TL\n53.25 0 Td\n(A ) Tj")
	expect(page(pdf)).toContain("T*\n-17.25 0 Td\n/F0 20 Tf")
	expect(page(pdf)).toContain("(BC) Tj")
	expect(data(pdf)).toContain(story("A \u200bBC"))
})
it("limits the exception to U+200B in area text and rejects invalid alignment and missing source units", () => {
	const point = {
		kind: "pointText",
		at: base.at,
		font: base.font,
		fill: base.fill,
		size: 12,
		text: base.lines[0],
	} as const
	expect(() => compileArtworkPdf(paragraphs(point))).toThrow(/U\+200B/u)
	expect(() =>
		compileIllustratorPdf(paragraphs({ ...base, lines: ["\u200b"] })),
	).toThrow(/nonempty/u)
	expect(() =>
		compileArtworkPdf(paragraphs({ ...base, lines: ["a\u200b\u200db"] })),
	).toThrow(/U\+200D/u)
	expect(() =>
		compileArtworkPdf(
			paragraphs({ ...base, align: "justify" } as unknown as ArtworkItem),
		),
	).toThrow(/alignment/u)
	expect(() =>
		compileArtworkPdf(
			paragraphs({
				...base,
				runs: [{ font: base.font, size: 12, fill: base.fill, length: 10 }],
			}),
		),
	).toThrow(/runs covering/u)
	const pdf = createPdfDocument()
	expect(() =>
		pdf.text((t) =>
			t.font(pdf.standardFont("Helvetica"), 12).show(base.lines[0]),
		),
	).toThrow(/U\+200B/u)
})
