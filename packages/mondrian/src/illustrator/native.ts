// SPDX-License-Identifier: MPL-2.0
import { sha256 } from "@noble/hashes/sha2.js"
import { concatBytes } from "@noble/hashes/utils.js"
import {
	ascii,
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
import { compileArtworkPdf, type ArtworkPdfOptions } from "./pdf.ts"
import type { ArtworkDocument } from "./artwork.ts"
import { proofFonts } from "./fonts.ts"
import { nativeArtwork } from "./native-art.ts"

export interface IllustratorMetadataOptions {
	/** Shared modification date of the page and Illustrator piece. Defaults to the Unix epoch for reproducibility. */
	readonly modified?: Date
	/** Assign these ICC bytes to the native Illustrator document without converting paint or image samples. Omit to leave it unassigned. */
	readonly documentProfile?: Uint8Array
}

export interface IllustratorPdfOptions
	extends IllustratorMetadataOptions, ArtworkPdfOptions {}

const blockSize = 65536

// Validate and snapshot both representations before any asynchronous load.
export function prepareIllustratorPdf(
	artwork: ArtworkDocument,
	options: IllustratorPdfOptions,
) {
	const { fonts } = options
	const pdf = compileArtworkPdf(artwork, {
		fonts: { ...proofFonts, ...fonts },
	})
	return {
		pdf,
		title: artwork.artboards[0]!.name,
		...prepareNative(artwork, options, fonts),
	}
}

export function prepareNative(
	artwork: ArtworkDocument,
	{ modified = new Date(0), documentProfile }: IllustratorMetadataOptions,
	fonts?: ArtworkPdfOptions["fonts"],
) {
	const timestamp = dateString(modified)
	const { native, meta } = nativeArtwork(
		artwork,
		modified,
		fonts,
		documentProfile,
	)
	return {
		timestamp,
		native,
		meta: ascii(meta),
	}
}
export function appendIllustratorPiece(
	pdf: PdfDocument,
	{ timestamp, meta }: ReturnType<typeof prepareNative>,
	frame: Uint8Array,
) {
	const compressed = concatBytes(ascii("%AI24_ZStandard_Data"), frame)
	const objects = [...pdf.objects]
	let last = objects.reduce((n, o) => Math.max(n, o.objectNumber), 0)
	function add<T extends PdfIndirectValue>(value: T): PdfReference<T> {
		objects.push(indirectObject(++last, value))
		return reference<T>(last)
	}
	// The marker is part of block one. NumBlock counts compressed streams.
	const count = Math.ceil(compressed.length / blockSize)
	const data: Record<string, PdfReference> = {}
	const metadata = add(stream({}, meta))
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
	return { objects, piece, add }
}

export function assembleIllustratorPdf(
	plan: ReturnType<typeof prepareIllustratorPdf>,
	frame: Uint8Array,
): PdfDocument {
	const { pdf, timestamp, title, native } = plan
	const { objects, piece, add } = appendIllustratorPiece(pdf, plan, frame)
	// This graph was just compiled from artwork. Every page belongs to it.
	for (const [index, page] of pdf.objects.entries()) {
		const value = page.value
		if (
			!value ||
			typeof value !== "object" ||
			value.kind !== "dictionary" ||
			!isPage(value)
		)
			continue
		const entries = value.entries
		objects[index] = indirectObject(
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
	}
	const info = add(
		dictionary({
			Title: asciiTextString(title),
			Creator: asciiTextString("Mondrian"),
			Producer: asciiTextString("mondrian.pdf"),
			ModDate: timestamp,
		}),
	)
	const id = hexString(
		// Reference line breaks can change while the reflowing story stays identical.
		sha256
			.create()
			.update(serializePdf(pdf))
			.update(native)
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
