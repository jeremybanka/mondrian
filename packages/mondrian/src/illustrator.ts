// SPDX-License-Identifier: MPL-2.0
import * as zlib from "node:zlib"
import type { PdfDocument } from "./objects.ts"
import type { ArtworkDocument } from "./illustrator/artwork.ts"
import {
	prepareIllustratorPdf,
	assembleIllustratorPdf,
	type IllustratorPdfOptions,
} from "./illustrator/native.ts"
import type { PdfDocumentBuilder } from "./document-builder.ts"
import {
	addIllustratorEditing,
	type IllustratorEditingOptions,
} from "./illustrator/editing.ts"
export * from "./illustrator/public.ts"

/** Add native Illustrator editing to a supported single-page PDF, preserving its public page.
 * Pass a live builder to retain authored item names and text frames.
 * Rejects unsupported content and existing Illustrator data.
 */
export function withIllustratorEditing(
	source: PdfDocumentBuilder | PdfDocument,
	options: IllustratorEditingOptions = {},
): Promise<PdfDocument> {
	return addIllustratorEditing(source, options, compress)
}

/** Synchronous editable PDF export using Node's native Zstandard encoder. */
export function compileIllustratorPdf(
	artwork: ArtworkDocument,
	options: IllustratorPdfOptions = {},
): PdfDocument {
	const plan = prepareIllustratorPdf(artwork, options)
	return assembleIllustratorPdf(plan, compress(plan.native))
}

function compress(data: Uint8Array) {
	if (typeof zlib.zstdCompressSync !== "function")
		throw new Error(
			"Editable Illustrator PDF output requires Node.js with Zstandard support",
		)
	return zlib.zstdCompressSync(data, {
		params: {
			[zlib.constants.ZSTD_c_contentSizeFlag]: 0,
			[zlib.constants.ZSTD_c_compressionLevel]: 3,
		},
	})
}

/** Portable editable PDF export. Node uses the same native encoder as the synchronous API. */
export async function compileIllustratorPdfAsync(
	artwork: ArtworkDocument,
	options: IllustratorPdfOptions = {},
): Promise<PdfDocument> {
	return compileIllustratorPdf(artwork, options)
}
