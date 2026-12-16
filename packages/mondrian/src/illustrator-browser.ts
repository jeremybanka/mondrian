// SPDX-License-Identifier: MPL-2.0
import type { PdfDocument } from "./objects.ts"
import type { ArtworkDocument } from "./illustrator/artwork.ts"
import {
	prepareIllustratorPdf,
	assembleIllustratorPdf,
	type IllustratorPdfOptions,
} from "./illustrator/native.ts"
import { compressIllustratorData } from "./illustrator/zstd.ts"
export * from "./illustrator/public.ts"

/** Portable editable PDF export. Loads the browser Zstandard encoder on first use. */
export async function compileIllustratorPdfAsync(
	artwork: ArtworkDocument,
	options: IllustratorPdfOptions = {},
): Promise<PdfDocument> {
	const plan = prepareIllustratorPdf(artwork, options)
	return assembleIllustratorPdf(
		plan,
		await compressIllustratorData(plan.native),
	)
}
