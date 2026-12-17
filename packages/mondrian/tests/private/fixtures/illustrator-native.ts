// SPDX-License-Identifier: MPL-2.0
import { zstdDecompressSync } from "node:zlib"
import { expect } from "vite-plus/test"
import {
	name,
	stream,
	parsePdf,
	validatePdf,
	type PdfDictionary,
	type PdfReference,
	type PdfStream,
} from "../../../src/index.ts"
import { decodeStructureStream } from "../../../src/parser/filters.ts"

export function engine(native: string) {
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

export function extract(file: Uint8Array) {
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
