// SPDX-License-Identifier: MPL-2.0
export type {
	ArtworkDocument,
	ArtworkItem,
	ArtworkLayer,
	ArtworkPoint,
	ArtworkAnchor,
	ArtworkContour,
} from "./illustrator/artwork.ts"
export {
	serializeIllustratorScript,
	type IllustratorScriptOptions,
} from "./illustrator/script.ts"
export { compileArtworkPdf, type ArtworkPdfOptions } from "./illustrator/pdf.ts"
export {
	compileIllustratorPdf,
	type IllustratorPdfOptions,
} from "./illustrator/native.ts"
export { artworkFromPdf } from "./illustrator/from-pdf.ts"
export type {
	PdfArtworkOptions,
	PdfArtworkText,
} from "./illustrator/pdf-text.ts"
