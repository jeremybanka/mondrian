// SPDX-License-Identifier: MPL-2.0
import type { Font } from "fontkit/core"
import { sha256 } from "@noble/hashes/sha2.js"
import { zlibSync } from "fflate"
import type { DocumentBuilder } from "../document-builder.ts"
import type { PdfTextBuilder } from "../content.ts"
import type { PdfObjectBuilder } from "../object-builder.ts"
import {
	array,
	ascii,
	asciiTextString,
	dictionary,
	literalString,
	name,
	stream,
} from "../objects.ts"
import type { ArtworkTextStyle } from "./artwork.ts"

declare const fontBrand: unique symbol
/** An immutable, reusable source for a separate subset in each PDF. */
export interface IllustratorFont {
	readonly [fontBrand]: true
	readonly postscriptName: string
}

const sources = new WeakMap<
	IllustratorFont,
	{ open: () => Font; cff: boolean }
>()

function outlineFormat(bytes: Uint8Array) {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
	const cff = bytes.length >= 12 && view.getUint32(0) === 0x4f54544f // OTTO
	if (bytes.length < 12 || (!cff && view.getUint32(0) !== 0x10000))
		throw new TypeError(
			"Expected a single static TrueType or OpenType CFF font",
		)
	const tags = new Set<string>()
	for (let i = 0; i < view.getUint16(4); i++) {
		const at = 12 + i * 16
		if (
			at + 16 > bytes.length ||
			view.getUint32(at + 8) + view.getUint32(at + 12) > bytes.length
		)
			throw new TypeError("Truncated font table")
		const tag = String.fromCharCode(...bytes.subarray(at, at + 4))
		if (["fvar", "CFF2", "COLR", "SVG ", "sbix", "CBDT"].includes(tag))
			throw new TypeError("Unsupported variable or color font table: " + tag)
		tags.add(tag)
	}
	for (const tag of [
		"head",
		"maxp",
		"name",
		"OS/2",
		"cmap",
		"hhea",
		"hmtx",
		"post",
		...(cff ? ["CFF "] : ["glyf", "loca"]),
	])
		if (!tags.has(tag))
			throw new TypeError("Missing required font table: " + tag)
	return cff
}

/** Supply licensed static sfnt bytes. No installed fonts or network access are used. */
export async function loadIllustratorFont(
	data: Uint8Array,
): Promise<IllustratorFont> {
	const bytes = Uint8Array.from(data)
	const cff = outlineFormat(bytes)
	const { openFont } = await import("./sfnt.ts")
	// Subsetting can rewrite component indices. Never share a parser or its
	// backing store between documents, even when exports run concurrently.
	const open = () => openFont(bytes.slice())
	const font = open()
	const postscriptName = font.postscriptName
	if (
		!postscriptName ||
		!/^[!-~]{1,63}$/u.test(postscriptName) ||
		/[[\](){}<>/%]/u.test(postscriptName)
	)
		throw new TypeError("Expected a valid PostScript name in the font")
	const rights = font["OS/2"].fsType
	if (
		rights.noEmbedding ||
		rights.noSubsetting ||
		rights.bitmapOnly ||
		rights.viewOnly
	)
		throw new TypeError(
			postscriptName + " does not permit editable subset embedding",
		)
	const face = Object.freeze({ postscriptName }) as IllustratorFont
	sources.set(face, { open, cff })
	return face
}

export function checkFont(key: string, face: IllustratorFont) {
	if (!sources.has(face))
		throw new TypeError("Expected a font from loadIllustratorFont for " + key)
	if (key !== face.postscriptName)
		throw new TypeError(
			"Font binding " + key + " does not match " + face.postscriptName,
		)
	return face
}

function hex(value: number) {
	return value.toString(16).padStart(4, "0")
}
function unicodeMap(targets: string[]) {
	const lines = [
		"/CIDInit /ProcSet findresource begin",
		"12 dict begin",
		"begincmap",
		"/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
		"/CMapName /Adobe-Identity-UCS def",
		"/CMapType 2 def",
		"1 begincodespacerange",
		"<0000> <FFFF>",
		"endcodespacerange",
	]
	for (let i = 0; i < targets.length; i += 100) {
		const block = targets.slice(i, i + 100)
		lines.push(block.length + " beginbfchar")
		for (const [j, str] of block.entries()) {
			const utf16 = str
				.split("")
				.map((unit) => hex(unit.charCodeAt(0)))
				.join("")
			lines.push("<" + hex(i + j + 1) + "> <" + utf16 + ">")
		}
		lines.push("endbfchar")
	}
	return ascii(
		[
			...lines,
			"endcmap",
			"CMapName currentdict /CMap defineresource pop",
			"end",
			"end",
			"",
		].join("\n"),
	)
}

function writeFont(
	objects: PdfObjectBuilder,
	font: Font,
	cff: boolean,
	program: Uint8Array,
	widths: number[],
	targets: string[],
) {
	const tag = Array.from(sha256(program).subarray(0, 6), (v) =>
		String.fromCharCode(65 + (v % 26)),
	).join("")
	const base = name(tag + "+" + font.postscriptName)
	const file = objects.add(
		stream(
			{
				Filter: name("FlateDecode"),
				...(cff
					? { Subtype: name("CIDFontType0C") }
					: { Length1: program.length }),
			},
			zlibSync(program),
		),
	)
	const { minX, minY, maxX, maxY } = font.bbox
	const scale = (n: number) => (n * 1000) / font.unitsPerEm
	const descriptor = objects.add(
		dictionary({
			Type: name("FontDescriptor"),
			FontName: base,
			Flags: 4 | (font.italicAngle ? 64 : 0),
			FontBBox: array(...[minX, minY, maxX, maxY].map(scale)),
			ItalicAngle: font.italicAngle,
			Ascent: scale(font.ascent),
			Descent: scale(font.descent),
			CapHeight: scale(font.capHeight),
			StemV: 80,
			...(cff ? { FontFile3: file } : { FontFile2: file }),
		}),
	)
	const descendant = objects.add(
		dictionary({
			Type: name("Font"),
			Subtype: name(cff ? "CIDFontType0" : "CIDFontType2"),
			BaseFont: base,
			CIDSystemInfo: dictionary({
				Registry: asciiTextString("Adobe"),
				Ordering: asciiTextString("Identity"),
				Supplement: 0,
			}),
			FontDescriptor: descriptor,
			...(!cff && { CIDToGIDMap: name("Identity") }),
			...(widths.length && { W: array(1, array(...widths)) }),
		}),
	)
	return dictionary({
		Type: name("Font"),
		Subtype: name("Type0"),
		BaseFont: base,
		Encoding: name("Identity-H"),
		DescendantFonts: array(descendant),
		ToUnicode: objects.add(stream({}, unicodeMap(targets))),
	})
}

export function createSubset(pdf: DocumentBuilder, face: IllustratorFont) {
	const { open, cff } = sources.get(face)!
	const font = open()
	const subset = font.createSubset()
	const widths: number[] = [],
		targets: string[] = []
	const handle = pdf.encodedFont((objects) =>
		writeFont(objects, font, cff, subset.encode(), widths, targets),
	)
	function layout(text: string, style: ArtworkTextStyle) {
		const { glyphs, positions } = font.layout(text)
		const chunks: { spacing: number; bytes: number[] }[] = []
		const tracking = style.characterSpacing ?? 0
		let advance = 0,
			source = ""
		for (const [i, glyph] of glyphs.entries()) {
			const str = String.fromCodePoint(...glyph.codePoints)
			if (!glyph.id)
				throw new TypeError(
					face.postscriptName + " has no glyph for " + JSON.stringify(str),
				)
			const cid = subset.includeGlyph(glyph)
			const { xAdvance, xOffset, yAdvance, yOffset } = positions[i]!
			if (
				!str ||
				xOffset ||
				yAdvance ||
				yOffset ||
				(targets[cid - 1] && targets[cid - 1] !== str)
			)
				throw new TypeError(
					"Unsupported glyph positioning or ambiguous text in " +
						face.postscriptName,
				)
			source += str
			targets[cid - 1] = str
			widths[cid - 1] = (glyph.advanceWidth * 1000) / font.unitsPerEm
			// PDF Tw does not apply to two-byte Identity-H codes. Include it
			// with the shaping adjustment in Tc, in unscaled text space.
			const spacing =
				tracking +
				(str === " " ? (style.wordSpacing ?? 0) : 0) +
				((xAdvance - glyph.advanceWidth) * style.size) / font.unitsPerEm
			advance += (glyph.advanceWidth * style.size) / font.unitsPerEm + spacing
			let chunk = chunks.at(-1)
			if (!chunk || chunk.spacing !== spacing) {
				chunk = { spacing, bytes: [] }
				chunks.push(chunk)
			}
			chunk.bytes.push(cid >> 8, cid & 255)
		}
		if (source !== text)
			throw new TypeError("Unsupported glyph order in " + face.postscriptName)
		return {
			advance: (advance * (style.horizontalScale ?? 100)) / 100,
			show(t: PdfTextBuilder) {
				let current = tracking
				for (const { spacing, bytes } of chunks) {
					if (current !== spacing) t.characterSpacing(spacing)
					current = spacing
					t.show(literalString(Uint8Array.from(bytes)))
				}
				if (current !== tracking) t.characterSpacing(tracking)
			},
		}
	}
	return { handle, layout }
}
