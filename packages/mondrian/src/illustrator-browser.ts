// SPDX-License-Identifier: MPL-2.0
import type { PdfDocument } from "./objects.ts"
import type { ArtworkDocument } from "./illustrator/artwork.ts"
import {
	prepareIllustratorPdf,
	assembleIllustratorPdf,
	type IllustratorPdfOptions,
} from "./illustrator/native.ts"
import { compressIllustratorData } from "./illustrator/zstd.ts"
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
	return addIllustratorEditing(source, options, compressIllustratorData)
}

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
