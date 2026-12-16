// SPDX-License-Identifier: MPL-2.0
import * as zlib from "node:zlib"
import type { PdfDocument } from "./objects.ts"
import type { ArtworkDocument } from "./illustrator/artwork.ts"
import {
	prepareIllustratorPdf,
	assembleIllustratorPdf,
	type IllustratorPdfOptions,
} from "./illustrator/native.ts"
export * from "./illustrator/public.ts"

/** Synchronous editable PDF export using Node's native Zstandard encoder. */
export function compileIllustratorPdf(
	artwork: ArtworkDocument,
	options: IllustratorPdfOptions = {},
): PdfDocument {
	const plan = prepareIllustratorPdf(artwork, options)
	if (typeof zlib.zstdCompressSync !== "function")
		throw new Error(
			"Editable Illustrator PDF output requires Node.js with Zstandard support",
		)
	const frame = zlib.zstdCompressSync(plan.native, {
		params: {
			[zlib.constants.ZSTD_c_contentSizeFlag]: 0,
			[zlib.constants.ZSTD_c_compressionLevel]: 3,
		},
	})
	return assembleIllustratorPdf(plan, frame)
}

/** Portable editable PDF export. Node uses the same native encoder as the synchronous API. */
export async function compileIllustratorPdfAsync(
	artwork: ArtworkDocument,
	options: IllustratorPdfOptions = {},
): Promise<PdfDocument> {
	return compileIllustratorPdf(artwork, options)
}
