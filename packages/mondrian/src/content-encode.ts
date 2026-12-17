// SPDX-License-Identifier: MPL-2.0

import { traceContour, type PdfPathGeometry } from "./authoring.ts"
import { ColorScope } from "./color.ts"
import type { PdfObjectBuilder } from "./object-builder.ts"
import type { PdfDictionary } from "./objects.ts"

import type {
	PdfContent,
	PdfContentRecord,
	PdfFont,
	PdfImage,
	PdfTextOperation,
} from "./content.ts"
import { getContentRecord } from "./content.ts"
import type { PdfOptionalContentGroup } from "./optional-content.ts"
import { ascii } from "./objects.ts"
import {
	encodePdfLiteralString,
	encodePdfName,
	formatPdfNumber,
} from "./syntax.ts"

export interface EncodedPageContent {
	readonly colorResources: PdfDictionary
	readonly bytes: Uint8Array
	readonly fonts: ReadonlyMap<PdfFont, string>
	readonly images: ReadonlyMap<PdfImage, string>
	readonly groups: ReadonlyMap<PdfOptionalContentGroup, string>
	readonly forms: ReadonlyMap<PdfContent, string>
}

export function encodePageContent(
	owner: symbol,
	contents: readonly PdfContent[],
	objects: PdfObjectBuilder,
): EncodedPageContent {
	const records = contents.map((content) => getContentRecord(content))
	const fonts = new Map<PdfFont, string>()
	const images = new Map<PdfImage, string>()
	const groups = new Map<PdfOptionalContentGroup, string>()
	const forms = new Map<PdfContent, string>()

	const collect = (record: PdfContentRecord): void => {
		if (record.owner !== owner) {
			throw new TypeError("PDF content belongs to another document builder")
		}

		if (
			record.kind === "optional-content" ||
			record.kind === "transform" ||
			record.kind === "group"
		) {
			if (record.kind === "optional-content" && !groups.has(record.group))
				groups.set(record.group, `OC${groups.size}`)
			record.content.forEach((child) => collect(getContentRecord(child)))
			return
		}
		if (record.kind === "form") return
		for (const operation of record.operations) {
			if (operation.op === "font" && !fonts.has(operation.font)) {
				fonts.set(operation.font, `F${fonts.size}`)
			} else if (operation.op === "drawImage" && !images.has(operation.image)) {
				images.set(operation.image, `Im${images.size}`)
			}
		}
	}
	records.forEach(collect)
	for (const content of contents) collectForms(content)
	function collectForms(content: PdfContent): void {
		const record = getContentRecord(content)
		if (record.kind === "form") {
			if (!forms.has(content)) forms.set(content, `Fm${forms.size}`)
		} else if (
			record.kind === "optional-content" ||
			record.kind === "transform" ||
			record.kind === "group"
		)
			record.content.forEach(collectForms)
	}
	const colors = new ColorScope(objects)
	const bytes = ascii(
		encodeRecords(
			records,
			fonts,
			images,
			colors,
			groups,
			new Map(
				[...forms].map(([content, alias]) => [
					getContentRecord(content),
					alias,
				]),
			),
		),
	)
	return {
		bytes,
		colorResources: colors.resources(),
		fonts,
		images,
		groups,
		forms,
	}
}

function encodeRecords(
	records: readonly PdfContentRecord[],
	fonts: ReadonlyMap<PdfFont, string>,
	images: ReadonlyMap<PdfImage, string>,
	colors: ColorScope,
	groups: ReadonlyMap<PdfOptionalContentGroup, string>,
	forms: ReadonlyMap<PdfContentRecord, string>,
): string {
	let result = ""

	for (const record of records) {
		if (record.kind === "optional-content") {
			result += `/OC /${groups.get(record.group)} BDC\nq\n`
			result += encodeRecords(
				record.content.map(getContentRecord),
				fonts,
				images,
				colors,
				groups,
				forms,
			)
			result += "Q\nEMC\n"
			continue
		}
		if (record.kind === "transform" || record.kind === "group") {
			result +=
				record.kind === "group"
					? "q\n"
					: `q\n${record.matrix.map(number).join(" ")} cm\n`
			if (record.kind === "group" && record.clip)
				result += encodeClip(record.clip)
			result += encodeRecords(
				record.content.map(getContentRecord),
				fonts,
				images,
				colors,
				groups,
				forms,
			)
			result += "Q\n"
			continue
		}

		if (record.kind === "form") {
			const handle = forms.get(record)!
			result += `q\n/${handle} Do\nQ\n`
			continue
		}
		if (record.kind === "text") {
			const layout = new Map<string, string>()
			let previousOffset = 0
			result += "q\nBT\n"
			if (record.authored) result += "0 Tc 0 Tw 100 Tz 0 Ts 0 TL\n"
			for (const operation of record.operations) {
				const state = encodeTextLayout(operation, fonts)
				if (state !== undefined) {
					result += state
					if (!record.authored) layout.set(operation.op, state)
					continue
				}
				switch (operation.op) {
					case "fillColor":
					case "strokeColor":
					case "paintState":
						result += colors.encode(operation)
						break
					case "lineWidth":
						result += `${number(operation.width)} w\n`
						break
					case "lineCap":
						result += `${{ butt: 0, round: 1, square: 2 }[operation.cap]} J\n`
						break
					case "renderingMode":
						result += `${operation.mode} Tr\n`
						break
					case "moveText":
						result += `${number(operation.x)} ${number(operation.y)} Td\n`
						break
					case "setTextMatrix":
						result += `${matrix(operation)} Tm\n`
						break
					case "nextLine":
						result += "T*\n"
						break
					case "show": {
						// T* preserves the previous line's X. Move by the difference.
						const offset = operation.offset ?? 0
						if (offset !== previousOffset)
							result += `${number(offset - previousOffset)} 0 Td\n`
						previousOffset = offset
						result += `${encodePdfLiteralString(operation.text)} Tj\n`
						break
					}
				}
			}
			// Preserve legacy text layout across fragments, independently of paint.
			// PDF text-state operators may appear outside BT/ET (PDF 1.6 §5.2).
			result += "ET\nQ\n" + [...layout.values()].join("")
			continue
		}

		result += "q\n"
		for (const operation of record.operations) {
			switch (operation.op) {
				case "fillColor":
				case "strokeColor":
				case "paintState":
					result += colors.encode(operation)
					break
				case "concatMatrix":
					result += `${matrix(operation)} cm\n`
					break
				case "lineWidth":
					result += `${number(operation.width)} w\n`
					break
				case "lineCap":
					result += `${{ butt: 0, round: 1, square: 2 }[operation.cap]} J\n`
					break
				case "curveTo":
					result += `${operation.points.map(number).join(" ")} c\n`
					break
				case "moveTo":
					result += `${number(operation.x)} ${number(operation.y)} m\n`
					break
				case "lineTo":
					result += `${number(operation.x)} ${number(operation.y)} l\n`
					break
				case "rectangle":
					result += `${number(operation.x)} ${number(operation.y)} ${number(operation.width)} ${number(operation.height)} re\n`
					break
				case "closePath":
					result += "h\n"
					break
				case "stroke":
					result += "S\n"
					break
				case "fill":
					result += operation.rule === "evenodd" ? "f*\n" : "f\n"
					break
				case "fillAndStroke":
					result += operation.rule === "evenodd" ? "B*\n" : "B\n"
					break
				case "drawImage":
					result += `q\n${number(operation.width)} 0 0 ${number(operation.height)} ${number(operation.x)} ${number(operation.y)} cm\n`
					result += `${encodePdfName(requireResourceName(images, operation.image))} Do\nQ\n`
					break
			}
		}
		result += "Q\n"
	}

	return result
}

function encodeClip(path: PdfPathGeometry) {
	let result = ""
	for (const contour of [path, ...(path.subpaths ?? [])])
		traceContour(
			{
				moveTo(x, y) {
					result += `${number(x)} ${number(y)} m\n`
				},
				lineTo(x, y) {
					result += `${number(x)} ${number(y)} l\n`
				},
				curveTo(...coords) {
					result += coords.map(number).join(" ") + " c\n"
				},
				closePath() {
					result += "h\n"
				},
			},
			contour,
		)
	return result + (path.fillRule === "evenodd" ? "W*" : "W") + " n\n"
}

function number(value: number): string {
	return formatPdfNumber(value)
}

function matrix(value: {
	readonly a: number
	readonly b: number
	readonly c: number
	readonly d: number
	readonly e: number
	readonly f: number
}): string {
	return [value.a, value.b, value.c, value.d, value.e, value.f]
		.map(number)
		.join(" ")
}

function requireResourceName<TResource>(
	resources: ReadonlyMap<TResource, string>,
	resource: TResource,
): string {
	const name = resources.get(resource)
	if (name === undefined) {
		throw new Error("A PDF content resource was not collected")
	}

	return name
}

function encodeTextLayout(
	operation: PdfTextOperation,
	fonts: ReadonlyMap<PdfFont, string>,
): string | undefined {
	switch (operation.op) {
		case "font":
			return `${encodePdfName(requireResourceName(fonts, operation.font))} ${number(operation.size)} Tf\n`
		case "leading":
			return `${number(operation.value)} TL\n`
		case "characterSpacing":
			return `${number(operation.value)} Tc\n`
		case "wordSpacing":
			return `${number(operation.value)} Tw\n`
		case "horizontalScale":
			return `${number(operation.value)} Tz\n`
		case "rise":
			return `${number(operation.value)} Ts\n`
		default:
			return undefined
	}
}
