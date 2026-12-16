// SPDX-License-Identifier: MPL-2.0
import { throwForPdfErrors } from "../diagnostics.ts"
import { dictionaryValue } from "../dictionary-lookup.ts"
import { replaceEntries } from "../dictionary-replace.ts"
import type { PdfDocumentBuilder } from "../document-builder.ts"
import { createPdfResolver, pdfValueName } from "../inspect.ts"
import {
	dictionary,
	indirectObject,
	type PdfDocument,
	type PdfIndirectValue,
	type PdfReference,
	type PdfDictionary,
	type PdfValue,
} from "../objects.ts"
import { inheritOptionalContentGroups } from "../optional-content.ts"
import { isKind } from "../parser/syntax.ts"
import { collectReferences, validatePdf } from "../validate.ts"
import { readArtwork } from "./from-pdf.ts"
import {
	appendIllustratorPiece,
	prepareNative,
	type IllustratorPdfOptions,
} from "./native.ts"
import type { PdfArtworkOptions } from "./pdf-text.ts"

export interface IllustratorEditingOptions extends IllustratorPdfOptions {
	/** Restore known frame geometry for PDF text without authoring hints. Return null for independent labels. */
	readonly areaText?: NonNullable<PdfArtworkOptions["areaText"]>
}

function requireDictionary(value: PdfIndirectValue | undefined) {
	if (!isKind(value, "dictionary"))
		throw new TypeError("Expected a PDF dictionary")
	return value
}

// Follow the actual page tree. Object order, inherited page attributes and
// unrelated, unreachable page objects must not affect the attachment point.
function editingTarget(pdf: PdfDocument) {
	throwForPdfErrors(validatePdf(pdf))
	if (Number(pdf.version) < 1.3)
		throw new TypeError("Illustrator PieceInfo requires PDF 1.3 or later")
	const resolve = createPdfResolver(pdf)
	const catalog = requireDictionary(resolve(pdf.root))
	if (dictionaryValue(catalog, "AcroForm") || dictionaryValue(catalog, "Perms"))
		throw new TypeError(
			"Cannot add Illustrator editing to forms or signed documents",
		)
	const existing = resolve(dictionaryValue(catalog, "PieceInfo"))
	if (
		existing &&
		dictionaryValue(requireDictionary(existing), "Illustrator") !== undefined
	)
		throw new TypeError("Document already contains Illustrator data")
	const pages: {
		page: PdfDictionary
		pageRef: PdfReference
		pieces: PdfDictionary
		pieceRef: PdfReference | undefined
	}[] = []
	const visited = new Set<number>()
	let counts: Map<number, number> | undefined
	function visit(ref: PdfValue | undefined, depth: number) {
		if (depth > 256) throw new RangeError("Page tree is too deep")
		if (!isKind(ref, "reference"))
			throw new TypeError("Expected an indirect page")
		if (visited.has(ref.objectNumber))
			throw new TypeError("Repeated page tree entry")
		visited.add(ref.objectNumber)
		const node = requireDictionary(resolve(ref))
		if (pdfValueName(resolve(dictionaryValue(node, "Type"))) === "Page") {
			if (dictionaryValue(node, "Group"))
				throw new TypeError(
					"Unsupported page transparency group or blending space",
				)
			const entry = dictionaryValue(node, "PieceInfo")
			const pieces =
				entry === undefined ? dictionary({}) : requireDictionary(resolve(entry))
			if (dictionaryValue(pieces, "Illustrator") !== undefined)
				throw new TypeError("Page already contains Illustrator data")
			if (isKind(entry, "reference")) {
				// Patching a shared piece dictionary would attach artwork to another owner.
				if (!counts) {
					counts = new Map()
					for (const object of pdf.objects) {
						const refs: PdfReference[] = []
						collectReferences(object.value, refs, new Set())
						for (const r of refs)
							counts.set(r.objectNumber, (counts.get(r.objectNumber) ?? 0) + 1)
					}
				}
				if (counts.get(entry.objectNumber) !== 1)
					throw new TypeError("Unsupported shared PieceInfo dictionary")
			}
			pages.push({
				page: node,
				pageRef: ref,
				pieces,
				pieceRef: isKind(entry, "reference") ? entry : undefined,
			})
			return
		}
		const kids = resolve(dictionaryValue(node, "Kids"))
		if (!isKind(kids, "array"))
			throw new TypeError("Expected page tree children")
		for (const kid of kids.items) visit(kid, depth + 1)
	}
	visit(dictionaryValue(catalog, "Pages"), 0)
	if (!pages.length) throw new TypeError("Illustrator editing requires pages")
	return pages
}

export async function addIllustratorEditing(
	source: PdfDocumentBuilder | PdfDocument,
	options: IllustratorEditingOptions,
	compress: (data: Uint8Array) => Uint8Array | Promise<Uint8Array>,
): Promise<PdfDocument> {
	const pdf = "compile" in source ? source.compile() : source
	const pages = editingTarget(pdf)
	const artwork = readArtwork(
		source,
		{
			areaText:
				options.areaText ??
				(({ lines }) => {
					if (lines.length > 1)
						throw new TypeError(
							"Multiline Illustrator text requires an explicit frame or areaText callback",
						)
					return null
				}),
		},
		pdf,
	)
	const plan = prepareNative(artwork, options)
	const { objects, piece } = appendIllustratorPiece(
		pdf,
		plan,
		await compress(plan.native),
	)
	const indices = new Map(objects.map((object, i) => [object.objectNumber, i]))
	function patch(ref: PdfReference, value: PdfIndirectValue) {
		const index = indices.get(ref.objectNumber)!
		objects[index] = indirectObject(ref.objectNumber, value, ref.generation)
	}
	for (const { page, pageRef, pieces, pieceRef } of pages) {
		const updated = replaceEntries(pieces, { Illustrator: piece })
		if (pieceRef) patch(pieceRef, updated)
		patch(
			pageRef,
			replaceEntries(page, {
				LastModified: plan.timestamp,
				PieceInfo: pieceRef ?? updated,
			}),
		)
	}
	const result = { ...pdf, objects }
	inheritOptionalContentGroups(pdf, result)
	throwForPdfErrors(validatePdf(result))
	return result
}
