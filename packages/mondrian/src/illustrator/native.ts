// SPDX-License-Identifier: MPL-2.0
import { createHash } from "node:crypto"
import * as zlib from "node:zlib"
import {
	asciiTextString,
	dateString,
	dictionary,
	hexString,
	indirectObject,
	reference,
	stream,
	type PdfDocument,
	type PdfIndirectValue,
	type PdfReference,
	type PdfDictionary,
} from "../objects.ts"
import { serializePdf } from "../serialize.ts"
import { compileArtworkPdf } from "./pdf.ts"
import type { ArtworkDocument } from "./artwork.ts"
import { nativeArtwork } from "./native-art.ts"

export interface IllustratorPdfOptions {
	/** Shared modification date of the page and Illustrator piece. Defaults to the Unix epoch for reproducibility. */
	readonly modified?: Date
}

const blockSize = 65536

/** Experimental Illustrator 31 editable PDF. The normal PDF page remains independently renderable. */
export function compileIllustratorPdf(
	artwork: ArtworkDocument,
	options: IllustratorPdfOptions = {},
): PdfDocument {
	const pdf = compileArtworkPdf(artwork, { fonts: { ArialMT: "Helvetica" } })
	const modified = options.modified ?? new Date(0)
	const timestamp = dateString(modified)
	const { native, meta } = nativeArtwork(artwork, modified)
	if (typeof zlib.zstdCompressSync !== "function")
		throw new Error(
			"Editable Illustrator PDF output requires Node.js with Zstandard support",
		)
	const compressed = Buffer.concat([
		Buffer.from("%AI24_ZStandard_Data"),
		zlib.zstdCompressSync(Buffer.from(native, "latin1"), {
			params: {
				[zlib.constants.ZSTD_c_contentSizeFlag]: 0,
				[zlib.constants.ZSTD_c_compressionLevel]: 3,
			},
		}),
	])
	const objects = [...pdf.objects]
	let last = objects.reduce((n, o) => Math.max(n, o.objectNumber), 0)
	function add<T extends PdfIndirectValue>(value: T): PdfReference<T> {
		objects.push(indirectObject(++last, value))
		return reference<T>(last)
	}
	const pageIndex = objects.findIndex(
		({ value }) =>
			value != null &&
			typeof value === "object" &&
			value.kind === "dictionary" &&
			isPage(value),
	)
	const page = objects[pageIndex]!
	const entries = (page.value as PdfDictionary).entries
	// The marker is part of block one. NumBlock counts compressed streams.
	const count = Math.ceil(compressed.length / blockSize)
	const data: Record<string, PdfReference> = {}
	const metadata = add(stream({}, Buffer.from(meta, "latin1")))
	for (let i = 0; i < count; i++) {
		data["AIPDFPrivateData" + (i + 1)] = add(
			stream({}, compressed.subarray(i * blockSize, (i + 1) * blockSize)),
		)
	}
	const payload = add(
		dictionary({
			AIMetaData: metadata,
			ContainerVersion: 11,
			CreatorVersion: 31,
			NumBlock: count,
			RoundtripStreamType: 2,
			RoundtripVersion: 31,
			...data,
		}),
	)
	const piece = add(dictionary({ LastModified: timestamp, Private: payload }))
	objects[pageIndex] = indirectObject(
		page.objectNumber,
		dictionary({
			...entries,
			ArtBox: entries.MediaBox,
			BleedBox: entries.MediaBox,
			CropBox: entries.MediaBox,
			TrimBox: entries.MediaBox,
			LastModified: timestamp,
			PieceInfo: dictionary({ Illustrator: piece }),
		}),
	)
	const info = add(
		dictionary({
			Title: asciiTextString(artwork.artboards[0]!.name),
			Creator: asciiTextString("Mondrian"),
			Producer: asciiTextString("mondrian.pdf"),
			ModDate: timestamp,
		}),
	)
	const id = hexString(
		// Reference line breaks can change while the reflowing story stays identical.
		createHash("sha256")
			.update(serializePdf(pdf))
			.update(native, "latin1")
			.update(timestamp.bytes)
			.digest()
			.subarray(0, 16),
	)
	return { ...pdf, version: "1.5", objects, info, id: [id, id] }
}
function isPage(value: PdfDictionary) {
	const type = value.entries.Type
	return (
		typeof type === "object" && type?.kind === "name" && type.value === "Page"
	)
}
