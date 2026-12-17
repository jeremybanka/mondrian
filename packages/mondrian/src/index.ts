// SPDX-License-Identifier: MPL-2.0

export type {
	PdfContour,
	PdfPathGeometry,
	PdfGroupOptions,
	PdfImagePlacement,
	PdfMatrix,
	PdfPaint,
	PdfPathAnchor,
	PdfPathOptions,
	PdfPoint,
	PdfRectangleOptions,
	PdfStroke,
	PdfTextFrame,
	PdfTextOptions,
	PdfTextStyle,
	PdfTransformOptions,
} from "./authoring.ts"
export type {
	PdfGraphicsBuilder,
	PdfContent,
	PdfFont,
	PdfImage,
	PdfTextBuilder,
	StandardFontName,
} from "./content.ts"
export type { PdfPageLayer } from "./page-layers.ts"
export type {
	PdfMetadata,
	PdfDocumentBuilder,
	PdfDocumentBuilderOptions,
	PdfPage,
	PdfPageOptions,
	PdfPageRotation,
	PdfPages,
	PdfPageTreeNode,
	PdfRectangle,
} from "./document-builder.ts"
export { createPdfDocument, pageSizes, rectangle } from "./document-builder.ts"
export type {
	PdfBlendingSpace,
	PdfCmykImageData,
	PdfRgbImageData,
	PdfRenderingIntent,
	PdfOutputIntent,
} from "./print-image.ts"
export type {
	PdfDiagnostic,
	PdfDiagnosticCode,
	PdfDiagnosticSeverity,
} from "./diagnostics.ts"
export { PdfValidationError } from "./diagnostics.ts"
export type {
	PdfObjectBuilder,
	PdfObjectBuilderBuildOptions,
	PdfObjectHandle,
} from "./object-builder.ts"
export { createPdfObjectBuilder } from "./object-builder.ts"
export type {
	PdfArray,
	PdfAnyName,
	PdfByteName,
	PdfCatalogDictionary,
	PdfCatalogEntries,
	PdfDictionary,
	PdfDictionaryByteEntry,
	PdfDictionaryEntries,
	PdfDirectObject,
	PdfDateString,
	PdfDocument,
	PdfGenerationNumber,
	PdfHexString,
	PdfIndirectObject,
	PdfIndirectValue,
	PdfInfoDictionary,
	PdfInfoEntries,
	PdfLiteralString,
	PdfName,
	PdfObjectNumber,
	PdfPageDictionary,
	PdfPageEntries,
	PdfPagesDictionary,
	PdfPagesEntries,
	PdfReference,
	PdfStream,
	PdfStreamEntries,
	PdfTextString,
	PdfValue,
	PdfVersion,
} from "./objects.ts"
export {
	array,
	ascii,
	asciiTextString,
	dateString,
	dictionary,
	dictionaryEntry,
	generationNumber,
	hexString,
	indirectObject,
	literalString,
	name,
	nameBytes,
	objectNumber,
	reference,
	stream,
	textString,
} from "./objects.ts"
export type { PdfParseOptions, PdfParseWarning } from "./parse.ts"
export { parsePdf, PdfParseError } from "./parse.ts"
export { serializePdf, serializePdfObjectBody } from "./serialize.ts"
export { validatePdf } from "./validate.ts"
export type { PdfValidationOptions } from "./validate.ts"

export type {
	PdfColor,
	PdfGrayColor,
	PdfRgbColor,
	PdfCmykColor,
	PdfProcessColor,
	PdfSeparationColor,
	PdfSpotColor,
	PdfTintTransform,
	PdfPaintState,
	PdfColorOperation,
	PdfColorBuilder,
} from "./color.ts"
export {
	rgb,
	gray,
	cmyk,
	separation,
	spot,
	fillColor,
	strokeColor,
	paintState,
} from "./color.ts"
export type { PdfColorContent, PdfBoundColorContent } from "./color-content.ts"
export {
	colorContent,
	bindColorContent,
	compressColorContent,
	formColorContent,
} from "./color-content.ts"

export type {
	PdfProcessingStep,
	PdfOptionalContentGroup,
	PdfOptionalContentGroupOptions,
	PdfOptionalContentConfiguration,
	PdfOptionalContentSelection,
	PdfInkOutputPolicy,
} from "./optional-content.ts"
export { selectPdfOptionalContent } from "./optional-content-select.ts"
