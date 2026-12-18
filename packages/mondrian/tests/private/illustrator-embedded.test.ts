// SPDX-License-Identifier: MPL-2.0
import { expect, it } from "vite-plus/test"
import { rgb, serializePdf } from "mondrian.pdf"
import {
	compileArtworkPdf,
	compileIllustratorPdf,
	compileIllustratorPdfAsync,
	loadIllustratorFont,
	type ArtworkItem,
	type IllustratorFont,
} from "mondrian.pdf/illustrator"
import { readPdf } from "mondrian.pdf/testing"
import {
	embeddedProof,
	sourceSans,
	regular,
	bold,
	fontBytes,
} from "../../examples/illustrator-embedded-fonts.ts"
import { paragraphs } from "../../examples/illustrator-paragraphs.ts"
import { extract, engine } from "./fixtures/illustrator-native.ts"

const fallback = {
	fonts: { [regular]: "Helvetica", [bold]: "Helvetica-Bold" },
} as const
const type = { font: regular, size: 12, fill: rgb(0, 0, 0) }
const label = {
	...type,
	kind: "pointText",
	at: [10, 50],
	text: "Café office",
} as const

it("embeds both static outlines and places each original glyph at its independently shaped origin", async () => {
	const options = await sourceSans()
	const art = embeddedProof()
	const file = serializePdf(await compileIllustratorPdfAsync(art, options))
	const raw = Buffer.from(file).toString("latin1")
	expect(raw).toMatch(
		/\/CIDFontType2 \/BaseFont \/[A-Z]{6}\+SourceSans3-Regular/u,
	)
	expect(raw).toMatch(/\/CIDFontType0 \/BaseFont \/[A-Z]{6}\+SourceSans3-Bold/u)
	expect(raw).toContain("/FontFile2 ")
	expect(raw).toContain("/FontFile3 ")
	expect(raw).toContain("/Subtype /CIDFontType0C")
	expect(raw.match(/\/ToUnicode /gu)).toHaveLength(2)
	expect(file.length).toBeLessThan(30000)
	const { pages, pageCharacters } = await readPdf(file)
	expect(pages[0]!.text).toBe("Wide words Wide words")
	// hb-shape on the two original fonts, including the w/o and r/d pairs.
	for (const [index, left, width, advances] of [
		[0, 16, 60, [786, 246, 555, 496, 200, 715, 542, 337, 555, 419]],
		[11, 108, 63, [813, 276, 573, 518, 200, 768, 555, 388, 573, 443]],
	] as const) {
		const advance = advances.reduce<number>((sum, n) => sum + n, 0) * 0.012
		expect(advance).toBeLessThan(width)
		let x = left + (width - advance) / 2
		for (const [i, n] of advances.entries()) {
			expect(pageCharacters[0]![index + i]!.x).toBeCloseTo(x, 3)
			x += n * 0.012
		}
	}
	const control = serializePdf(compileIllustratorPdf(art, fallback))
	expect(extract(control).native).toBe(extract(file).native)
	const starts = (await readPdf(control)).pageCharacters[0]!.filter(
		(c) => c.text === "W",
	)
	expect(starts[0]!.x).toBeCloseTo(14.662, 3)
	expect(starts[1]!.x).toBeCloseTo(105.828, 3)
})

it("keeps the hinted story and style indices byte-identical and omits only the hint on the page", async () => {
	const options = await sourceSans()
	const art = embeddedProof(true)
	const file = serializePdf(compileIllustratorPdf(art, options))
	const { native } = extract(file)
	expect(native).toBe(
		extract(serializePdf(compileIllustratorPdf(art, fallback))).native,
	)
	expect(native).toContain(
		"%%DocumentFonts: SourceSans3-Regular SourceSans3-Bold\r",
	)
	expect(engine(native)).toContain(
		Buffer.from("well-\u200bknown", "utf16le").swap16().toString("latin1"),
	)
	expect(Buffer.from(file).toString("latin1")).toContain("<0004> <002d>")
	const { pageCharacters } = await readPdf(file)
	expect(pageCharacters[0]![0]!.x).toBeCloseTo(79.808, 3)
	expect(pageCharacters[0]![5]).toMatchObject({ text: "k", y: 54 })
	expect(pageCharacters[0]![5]!.x).toBeCloseTo(73.91, 3)
	const plain = paragraphs({ ...label, text: "well-known", kind: "pointText" })
	const word = (text: string) =>
		paragraphs({
			...type,
			kind: "areaText",
			at: [10, 50],
			width: 80,
			height: 40,
			firstBaseline: 14,
			leading: 16,
			align: "center",
			flow: "reflow",
			lines: [text],
		})
	const bytes = (text: string) =>
		serializePdf(compileArtworkPdf(word(text), options))
	expect(bytes("well-\u200bknown")).toEqual(bytes("well-known"))
	expect(
		(await readPdf(serializePdf(compileArtworkPdf(plain, options)))).pages[0]!
			.text,
	).toBe("well-known")
})

it("snapshots the source, reuses subsets within one file and extracts accented composites and ligatures", async () => {
	const data = await fontBytes(regular + ".ttf")
	const pending = loadIllustratorFont(data)
	data.fill(0)
	const face = await pending
	expect(face.postscriptName).toBe(regular)
	const options = { fonts: { [regular]: face } }
	const art = paragraphs(label, { ...label, at: [10, 20], text: "office Café" })
	const [a, b] = await Promise.all([
		compileIllustratorPdfAsync(art, options),
		compileIllustratorPdfAsync(art, options),
	])
	const bytes = serializePdf(a)
	expect(bytes).toEqual(serializePdf(b))
	expect(
		Buffer.from(bytes)
			.toString("latin1")
			.match(/\/FontFile2 /gu),
	).toHaveLength(1)
	expect((await readPdf(bytes)).pages[0]!.text).toMatch(
		/Café office\s+office Café/u,
	)
})

it("aligns only the gaps between glyphs and keeps native tracking on the full story", async () => {
	const options = await sourceSans()
	for (const font of [regular, bold]) {
		const items = (["left", "center", "right"] as const).map((align, i) => ({
			...type,
			font,
			size: 10,
			kind: "areaText" as const,
			at: [20, 85 - i * 30] as const,
			width: 120,
			height: 29,
			firstBaseline: 11,
			leading: 12,
			align,
			flow: "fixed" as const,
			lines: ["H", "HHH"],
		}))
		const origins = async (characterSpacing: number) => {
			const art = paragraphs(
				...items.map((item) => ({ ...item, characterSpacing })),
			)
			const bytes = serializePdf(await compileIllustratorPdfAsync(art, options))
			if (characterSpacing)
				expect(engine(extract(bytes).native).match(/\/8 100\b/gu)).toHaveLength(
					3,
				)
			const { pageCharacters } = await readPdf(bytes)
			return pageCharacters[0]!.filter((c) => c.text === "H").map((c) => c.x)
		}
		const plain = await origins(0)
		const tracked = await origins(1)
		// One H never moves. For HHH only the two gaps expand.
		expect(tracked).toHaveLength(12)
		const shifts = [0, 0, 1, 2, 0, -1, 0, 1, 0, -2, -1, 0]
		for (const [i, x] of tracked.entries())
			expect(x - plain[i]!).toBeCloseTo(shifts[i]!, 3)
	}
})

it("includes word and character spacing, horizontal scale and mixed substitutes in right alignment", async () => {
	const options = await sourceSans()
	const text: ArtworkItem = {
		...type,
		kind: "areaText",
		at: [10, 50],
		width: 100,
		height: 40,
		firstBaseline: 14,
		leading: 16,
		align: "right",
		flow: "fixed",
		lines: ["A A!"],
		runs: [
			{
				...type,
				length: 3,
				wordSpacing: 2,
				characterSpacing: 1,
				horizontalScale: 75,
			},
			{ ...type, font: "Helvetica", length: 1, characterSpacing: -0.6 },
		],
	}
	const result = await readPdf(
		serializePdf(compileArtworkPdf(paragraphs(text), options)),
	)
	const x = 110 - ((2 * 544 + 200) * 0.012 + 3 + 2) * 0.75 - 278 * 0.012
	expect(result.pageCharacters[0]![0]!.x).toBeCloseTo(x, 3)
	expect(result.pageCharacters[0]!.at(-1)!.x).toBeCloseTo(110 - 278 * 0.012, 3)
})

it("rejects mismatched bindings, unrepresentable glyphs and fabricated handles without substituting", async () => {
	const options = await sourceSans()
	const compile = (text: string, face: IllustratorFont) =>
		compileIllustratorPdfAsync(paragraphs({ ...label, text }), {
			fonts: { [regular]: face },
		})
	await expect(compile("hello", options.fonts[bold]!)).rejects.toThrow(
		/does not match/u,
	)
	await expect(
		compile("hello", { postscriptName: regular } as IllustratorFont),
	).rejects.toThrow(/loadIllustratorFont/u)
	await expect(compile("🌱", options.fonts[regular]!)).rejects.toThrow(
		/no glyph/u,
	)
	await expect(compile("X\u0301", options.fonts[regular]!)).rejects.toThrow(
		/glyph positioning/u,
	)
	await expect(compile("ff ﬀ", options.fonts[regular]!)).rejects.toThrow(
		/ambiguous text/u,
	)
	await expect(compile("a\u0301", options.fonts[regular]!)).rejects.toThrow(
		/Unsupported glyph/u,
	)
})

it("rejects malformed, variable and embedding-restricted inputs", async () => {
	const data = await fontBytes(regular + ".ttf")
	await expect(loadIllustratorFont(new Uint8Array())).rejects.toThrow(/static/u)
	await expect(loadIllustratorFont(data.subarray(0, 40))).rejects.toThrow(
		/Truncated/u,
	)
	const modified = Buffer.from(data)
	modified.write("fvar", 12, "ascii")
	await expect(loadIllustratorFont(modified)).rejects.toThrow(/variable/u)
	modified.writeUInt16BE(0, 4)
	await expect(loadIllustratorFont(modified)).rejects.toThrow(
		/Missing required/u,
	)
	const invalid = Buffer.from(data)
	const ps = Buffer.from(regular, "utf16le").swap16()
	// The first occurrence is part of the unique ID. The last is name ID 6.
	const at = invalid.lastIndexOf(ps)
	expect(at).toBeGreaterThan(0)
	invalid[at + 1] = 47
	await expect(loadIllustratorFont(invalid)).rejects.toThrow(/PostScript name/u)
	const offset = data.readUInt32BE(data.indexOf("OS/2") + 8)
	for (const flags of [2, 4, 256, 512]) {
		data.writeUInt16BE(flags, offset + 8)
		await expect(loadIllustratorFont(data)).rejects.toThrow(
			/permit editable subset/u,
		)
	}
	data.writeUInt16BE(8, offset + 8)
	expect((await loadIllustratorFont(data)).postscriptName).toBe(regular)
})
