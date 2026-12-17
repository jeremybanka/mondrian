// SPDX-License-Identifier: MPL-2.0
export { loadIllustratorFont, type IllustratorFont } from "./embedded-font.ts"
export type {
	ArtworkDocument,
	ArtworkItem,
	ArtworkLayer,
	ArtworkTextRun,
	ArtworkTextStyle,
	ArtworkPoint,
	ArtworkAnchor,
	ArtworkContour,
	ArtworkClip,
} from "./artwork.ts"
export {
	serializeIllustratorScript,
	type IllustratorScriptOptions,
} from "./script.ts"
export { compileArtworkPdf, type ArtworkPdfOptions } from "./pdf.ts"
export type { IllustratorPdfOptions } from "./native.ts"
export { artworkFromPdf } from "./from-pdf.ts"
export type { PdfArtworkOptions, PdfArtworkText } from "./pdf-text.ts"
export type { IllustratorEditingOptions } from "./editing.ts"
