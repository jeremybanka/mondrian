// SPDX-License-Identifier: MPL-2.0

import { lineOffset, textAdvance } from "./text-layout.ts"
import type { PdfColorBuilder, PdfColorOperation } from "./color.ts"
import { colorBuilder } from "./color.ts"

import type { PdfObjectBuilder } from "./object-builder.ts"
import type { PdfDictionary, PdfLiteralString } from "./objects.ts"
import { literalString } from "./objects.ts"
import type { PdfCmykImageData, PdfRgbImageData } from "./print-image.ts"
import { imagePixelCount } from "./print-image.ts"
import { validateRgbImage } from "./rgb-image.ts"

declare const pdfFontBrand: unique symbol
declare const pdfImageBrand: unique symbol
declare const pdfContentBrand: unique symbol

/** An opaque font resource owned by one PDF document builder. */
export interface PdfFont {
	readonly [pdfFontBrand]: "PdfFont"
}

/** An opaque image resource owned by one PDF document builder. */
export interface PdfImage {
	readonly [pdfImageBrand]: "PdfImage"
}

/** An opaque, automatically scoped page-content fragment. */
export interface PdfContent {
	readonly [pdfContentBrand]: "PdfContent"
}

export type StandardFontName =
	| "Times-Roman"
	| "Times-Bold"
	| "Times-Italic"
	| "Times-BoldItalic"
	| "Helvetica"
	| "Helvetica-Bold"
	| "Helvetica-Oblique"
	| "Helvetica-BoldOblique"
	| "Courier"
	| "Courier-Bold"
	| "Courier-Oblique"
	| "Courier-BoldOblique"
	| "Symbol"
	| "ZapfDingbats"

type PdfImageBitsPerComponent = 8

interface StrokeBuilder<T> {
	lineWidth(width: number): T
	lineCap(cap: "butt" | "round" | "square"): T
}

export interface PdfTextBuilder
	extends PdfColorBuilder<PdfTextBuilder>, StrokeBuilder<PdfTextBuilder> {
	/** PDF text rendering mode: 0 fill, 1 stroke, 2 both, 3 invisible. Clipping is unsupported. */
	renderingMode(mode: 0 | 1 | 2 | 3): PdfTextBuilder
	font(font: PdfFont, size: number): PdfTextBuilder
	moveText(x: number, y: number): PdfTextBuilder
	setTextMatrix(
		a: number,
		b: number,
		c: number,
		d: number,
		e: number,
		f: number,
	): PdfTextBuilder
	leading(value: number): PdfTextBuilder
	nextLine(): PdfTextBuilder
	show(value: string | PdfLiteralString): PdfTextBuilder
	characterSpacing(value: number): PdfTextBuilder
	wordSpacing(value: number): PdfTextBuilder
	horizontalScale(value: number): PdfTextBuilder
	rise(value: number): PdfTextBuilder
}

export interface PdfGraphicsBuilder
	extends
		PdfColorBuilder<PdfGraphicsBuilder>,
		StrokeBuilder<PdfGraphicsBuilder> {
	concatMatrix(
		a: number,
		b: number,
		c: number,
		d: number,
		e: number,
		f: number,
	): PdfGraphicsBuilder
	curveTo(
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		x: number,
		y: number,
	): PdfGraphicsBuilder
	moveTo(x: number, y: number): PdfGraphicsBuilder
	lineTo(x: number, y: number): PdfGraphicsBuilder
	rectangle(
		x: number,
		y: number,
		width: number,
		height: number,
	): PdfGraphicsBuilder
	closePath(): PdfGraphicsBuilder
	stroke(): PdfGraphicsBuilder
	fill(rule?: "nonzero" | "evenodd"): PdfGraphicsBuilder
	fillAndStroke(rule?: "nonzero" | "evenodd"): PdfGraphicsBuilder
	drawImage(
		image: PdfImage,
		x: number,
		y: number,
		width: number,
		height: number,
	): PdfGraphicsBuilder
}

type StrokeOperation =
	| Readonly<{ op: "lineWidth"; width: number }>
	| Readonly<{ op: "lineCap"; cap: "butt" | "round" | "square" }>

export type PdfTextOperation =
	| StrokeOperation
	| PdfColorOperation
	| Readonly<{ op: "renderingMode"; mode: 0 | 1 | 2 | 3 }>
	| Readonly<{
			op: "font"
			font: PdfFont
			size: number
	  }>
	| Readonly<{
			op: "moveText"
			x: number
			y: number
	  }>
	| Readonly<{
			op: "setTextMatrix"
			a: number
			b: number
			c: number
			d: number
			e: number
			f: number
	  }>
	| Readonly<{
			op: "leading"
			value: number
	  }>
	| Readonly<{
			op: "nextLine"
	  }>
	| Readonly<{
			op: "show"
			text: PdfLiteralString
			/** Original framed text when the PDF omits break opportunities. */
			source?: string
			/** Public displacement from the frame edge, independent of the editable origin. */
			offset?: number
	  }>
	| Readonly<{
			op: "characterSpacing"
			value: number
	  }>
	| Readonly<{
			op: "wordSpacing"
			value: number
	  }>
	| Readonly<{
			op: "horizontalScale"
			value: number
	  }>
	| Readonly<{
			op: "rise"
			value: number
	  }>

type PdfGraphicsOperation =
	| PdfColorOperation
	| StrokeOperation
	| Readonly<{ op: "curveTo"; points: readonly number[] }>
	| Readonly<{
			op: "concatMatrix"
			a: number
			b: number
			c: number
			d: number
			e: number
			f: number
	  }>
	| Readonly<{
			op: "moveTo"
			x: number
			y: number
	  }>
	| Readonly<{
			op: "lineTo"
			x: number
			y: number
	  }>
	| Readonly<{
			op: "rectangle"
			x: number
			y: number
			width: number
			height: number
	  }>
	| Readonly<{
			op: "closePath"
	  }>
	| Readonly<{
			op: "stroke"
	  }>
	| Readonly<{
			op: "fill"
			rule: "nonzero" | "evenodd"
	  }>
	| Readonly<{
			op: "fillAndStroke"
			rule: "nonzero" | "evenodd"
	  }>
	| Readonly<{
			op: "drawImage"
			image: PdfImage
			x: number
			y: number
			width: number
			height: number
	  }>

export type FontWriter = (objects: PdfObjectBuilder) => PdfDictionary
export type PdfFontRecord = { readonly owner: symbol } & (
	| { readonly baseFont: StandardFontName; readonly write?: never }
	| { readonly write: FontWriter; readonly baseFont?: never }
)

interface PdfImageRecordBase {
	readonly owner: symbol
	readonly bytes: Uint8Array
	readonly width: number
	readonly height: number
	readonly bitsPerComponent: PdfImageBitsPerComponent
}

/** Byte encoding determines compression; color space describes the samples. */
export type PdfImageRecord = PdfImageRecordBase &
	(
		| {
				readonly encoding: "jpeg"
				readonly colorSpace: "DeviceGray" | "DeviceRGB"
				readonly alpha?: never
		  }
		| {
				readonly encoding: "raw"
				readonly colorSpace: "DeviceCMYK" | "DeviceRGB"
				readonly alpha?: Uint8Array
				readonly sourceProfile?: Uint8Array
				readonly renderingIntent?: import("./print-image.ts").PdfRenderingIntent
		  }
	)

type JpegMetadata = Pick<
	Extract<PdfImageRecord, { encoding: "jpeg" }>,
	"width" | "height" | "bitsPerComponent" | "colorSpace"
>

interface PdfTextContentRecord {
	readonly authored?: {
		readonly name?: string
		readonly frame?: import("./authoring.ts").PdfTextFrame
	}
	readonly owner: symbol
	readonly kind: "text"
	readonly operations: readonly PdfTextOperation[]
}

interface PdfGraphicsContentRecord {
	readonly name?: string
	readonly owner: symbol
	readonly kind: "graphics"
	readonly operations: readonly PdfGraphicsOperation[]
}

export type PdfContainerContentRecord = {
	readonly owner: symbol
	readonly content: readonly PdfContent[]
} & (
	| {
			readonly kind: "group"
			readonly name?: string
			readonly clip?: import("./authoring.ts").PdfPathGeometry
	  }
	| {
			readonly kind: "optional-content"
			readonly group: import("./optional-content.ts").PdfOptionalContentGroup
	  }
	| {
			readonly kind: "transform"
			readonly matrix: readonly [number, number, number, number, number, number]
	  }
	| {
			readonly kind: "form"
			readonly bbox: readonly [number, number, number, number]
			readonly matrix: readonly [number, number, number, number, number, number]
	  }
)

export type PdfContentRecord =
	| PdfTextContentRecord
	| PdfGraphicsContentRecord
	| PdfContainerContentRecord

export function createContainerContent(
	record: PdfContainerContentRecord,
): PdfContent {
	for (const child of record.content)
		assertOwnedBy(getContentRecord(child).owner, record.owner, "content")
	return createContentHandle(
		Object.freeze({ ...record, content: Object.freeze([...record.content]) }),
	)
}

export function contentUsesFont(content: PdfContent): boolean {
	const record = getContentRecord(content)
	return "operations" in record
		? record.operations.some((op) => op.op === "font")
		: record.content.some(contentUsesFont)
}

const standardFontNames: ReadonlySet<string> = new Set([
	"Times-Roman",
	"Times-Bold",
	"Times-Italic",
	"Times-BoldItalic",
	"Helvetica",
	"Helvetica-Bold",
	"Helvetica-Oblique",
	"Helvetica-BoldOblique",
	"Courier",
	"Courier-Bold",
	"Courier-Oblique",
	"Courier-BoldOblique",
	"Symbol",
	"ZapfDingbats",
])

const winAnsiSpecialCharacters = new Map<number, number>([
	[0x20ac, 0x80],
	[0x201a, 0x82],
	[0x0192, 0x83],
	[0x201e, 0x84],
	[0x2026, 0x85],
	[0x2020, 0x86],
	[0x2021, 0x87],
	[0x02c6, 0x88],
	[0x2030, 0x89],
	[0x0160, 0x8a],
	[0x2039, 0x8b],
	[0x0152, 0x8c],
	[0x017d, 0x8e],
	[0x2018, 0x91],
	[0x2019, 0x92],
	[0x201c, 0x93],
	[0x201d, 0x94],
	[0x2022, 0x95],
	[0x2013, 0x96],
	[0x2014, 0x97],
	[0x02dc, 0x98],
	[0x2122, 0x99],
	[0x0161, 0x9a],
	[0x203a, 0x9b],
	[0x0153, 0x9c],
	[0x017e, 0x9e],
	[0x0178, 0x9f],
])

const fontRecords = new WeakMap<PdfFont, PdfFontRecord>()
const imageRecords = new WeakMap<PdfImage, PdfImageRecord>()
const contentRecords = new WeakMap<PdfContent, PdfContentRecord>()

export function createFontHandle(
	owner: symbol,
	baseFont: StandardFontName,
): PdfFont {
	assertOwner(owner)
	if (!standardFontNames.has(baseFont)) {
		throw new TypeError(`Unknown PDF standard font: ${String(baseFont)}`)
	}

	const font = Object.freeze({}) as PdfFont
	fontRecords.set(font, Object.freeze({ owner, baseFont }))
	return font
}

// Internal backends supply pre-encoded glyphs and finish the shared subset
// when the document's resource dictionaries are built.
export function createEncodedFont(owner: symbol, write: FontWriter): PdfFont {
	const font = Object.freeze({}) as PdfFont
	fontRecords.set(font, Object.freeze({ owner, write }))
	return font
}

export function createImageHandle(owner: symbol, bytes: Uint8Array): PdfImage {
	assertOwner(owner)
	if (!(bytes instanceof Uint8Array)) {
		throw new TypeError("PDF image data must be a Uint8Array")
	}

	if (bytes.length === 0) {
		throw new RangeError("PDF image data cannot be empty")
	}

	const metadata = parseJpeg(bytes)

	const image = Object.freeze({}) as PdfImage
	imageRecords.set(
		image,
		Object.freeze({
			owner,
			encoding: "jpeg",
			bytes: bytes.slice(),
			...metadata,
		}),
	)
	return image
}

export function createCmykImageHandle(
	owner: symbol,
	input: PdfCmykImageData,
): PdfImage {
	assertOwner(owner)
	const pixels = imagePixelCount(input.width, input.height)
	if (!(input.data instanceof Uint8Array) || input.data.length !== pixels * 4)
		throw new TypeError("CMYK data must contain four bytes per pixel")
	if (
		input.alpha !== undefined &&
		(!(input.alpha instanceof Uint8Array) || input.alpha.length !== pixels)
	)
		throw new TypeError("Image alpha must contain one byte per pixel")
	const image = Object.freeze({}) as PdfImage
	imageRecords.set(
		image,
		Object.freeze({
			owner,
			encoding: "raw",
			width: input.width,
			height: input.height,
			bitsPerComponent: 8,
			colorSpace: "DeviceCMYK",
			bytes: Uint8Array.from(input.data),
			...(input.alpha === undefined
				? {}
				: { alpha: Uint8Array.from(input.alpha) }),
		}),
	)
	return image
}

export function createRgbImageHandle(
	owner: symbol,
	input: PdfRgbImageData,
): PdfImage {
	assertOwner(owner)
	validateRgbImage(input)
	const image = Object.freeze({}) as PdfImage
	imageRecords.set(
		image,
		Object.freeze({
			owner,
			encoding: "raw",
			colorSpace: "DeviceRGB",
			bitsPerComponent: 8,
			width: input.width,
			height: input.height,
			bytes: Uint8Array.from(input.data),
			sourceProfile: Uint8Array.from(input.sourceProfile),
			...(input.alpha === undefined
				? {}
				: { alpha: Uint8Array.from(input.alpha) }),
			...(input.renderingIntent === undefined
				? {}
				: { renderingIntent: input.renderingIntent }),
		}),
	)
	return image
}

export function parseJpeg(bytes: Uint8Array): JpegMetadata {
	if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
		throw new TypeError("JPEG data must start with an SOI marker")
	}

	let offset = 2
	let inEntropyData = false
	let foundScan = false
	let foundEnd = false
	let foundQuantizationTable = false
	let foundHuffmanTable = false
	let entropyBytes = 0
	const quantizationTables = new Set<number>()
	const dcHuffmanTables = new Set<number>()
	const acHuffmanTables = new Set<number>()
	let frameComponents: ReadonlyMap<number, number> | undefined
	let metadata: JpegMetadata | undefined

	while (offset < bytes.length) {
		if (bytes[offset] !== 0xff) {
			if (!inEntropyData) {
				throw new TypeError("JPEG data contains bytes outside a marker segment")
			}

			entropyBytes += 1
			offset += 1
			continue
		}

		while (bytes[offset] === 0xff) {
			offset += 1
		}

		const marker = bytes[offset]
		offset += 1
		if (marker === undefined) {
			break
		}

		if (marker === 0x00 && inEntropyData) {
			entropyBytes += 1
			continue
		}

		if (marker === 0xd9) {
			foundEnd = true
			break
		}

		if (
			marker === 0x01 ||
			marker === 0xd8 ||
			(marker >= 0xd0 && marker <= 0xd7)
		) {
			continue
		}

		inEntropyData = false

		if (offset + 2 > bytes.length) {
			throw new TypeError("JPEG marker is missing its segment length")
		}

		const length =
			((bytes[offset] as number) << 8) | (bytes[offset + 1] as number)
		if (length < 2 || offset + length > bytes.length) {
			throw new TypeError("JPEG marker has an invalid segment length")
		}

		const payload = offset + 2
		if (marker === 0xdb) {
			parseQuantizationTables(bytes, payload, length - 2, quantizationTables)
			foundQuantizationTable = true
		} else if (marker === 0xc4) {
			parseHuffmanTables(
				bytes,
				payload,
				length - 2,
				dcHuffmanTables,
				acHuffmanTables,
			)
			foundHuffmanTable = true
		}

		if (isStartOfFrame(marker)) {
			if (length < 8) {
				throw new TypeError("JPEG frame header is truncated")
			}

			const bitsPerComponent = bytes[payload]
			const height = readUint16(bytes, payload + 1)
			const width = readUint16(bytes, payload + 3)
			const components = bytes[payload + 5]
			if (
				components === undefined ||
				length !== 8 + components * 3 ||
				width <= 0 ||
				height <= 0
			) {
				throw new TypeError("JPEG frame header is invalid")
			}

			if (bitsPerComponent !== 8) {
				throw new TypeError("Only 8-bit JPEG images are supported")
			}

			if (components !== 1 && components !== 3) {
				throw new TypeError(
					"Only grayscale and three-component JPEG images are supported",
				)
			}

			metadata = {
				width,
				height,
				bitsPerComponent: 8,
				colorSpace: components === 1 ? "DeviceGray" : "DeviceRGB",
			}
			const parsedComponents = new Map<number, number>()
			for (let index = 0; index < components; index += 1) {
				const componentOffset = payload + 6 + index * 3
				const identifier = bytes[componentOffset]
				const sampling = bytes[componentOffset + 1]
				const quantizationTable = bytes[componentOffset + 2]
				if (
					identifier === undefined ||
					sampling === undefined ||
					quantizationTable === undefined ||
					parsedComponents.has(identifier) ||
					quantizationTable > 3
				) {
					throw new TypeError("JPEG frame components are invalid")
				}
				const horizontalSampling = sampling >>> 4
				const verticalSampling = sampling & 0x0f
				if (
					horizontalSampling < 1 ||
					horizontalSampling > 4 ||
					verticalSampling < 1 ||
					verticalSampling > 4
				) {
					throw new TypeError("JPEG frame sampling factors are invalid")
				}

				parsedComponents.set(identifier, quantizationTable)
			}
			frameComponents = parsedComponents
		} else if (isAnyStartOfFrame(marker)) {
			throw new TypeError("Only baseline JPEG images are supported")
		}

		if (marker === 0xda) {
			validateScanHeader(
				bytes,
				payload,
				length,
				frameComponents,
				quantizationTables,
				dcHuffmanTables,
				acHuffmanTables,
			)
			foundScan = true
			inEntropyData = true
		}

		offset += length
	}

	if (metadata === undefined) {
		throw new TypeError("JPEG data does not contain a supported frame header")
	}

	if (
		!foundScan ||
		!foundEnd ||
		!foundQuantizationTable ||
		!foundHuffmanTable ||
		entropyBytes === 0
	) {
		throw new TypeError(
			"JPEG data must contain quantization, Huffman, scan-data, and EOI segments",
		)
	}

	return metadata
}

function readUint16(bytes: Uint8Array, offset: number): number {
	return ((bytes[offset] as number) << 8) | (bytes[offset + 1] as number)
}

function isStartOfFrame(marker: number): boolean {
	return marker === 0xc0
}

function isAnyStartOfFrame(marker: number): boolean {
	return (
		marker >= 0xc0 &&
		marker <= 0xcf &&
		marker !== 0xc4 &&
		marker !== 0xc8 &&
		marker !== 0xcc
	)
}

function parseQuantizationTables(
	bytes: Uint8Array,
	offset: number,
	length: number,
	result: Set<number>,
): void {
	const end = offset + length
	while (offset < end) {
		const specification = bytes[offset]
		if (specification === undefined) {
			throw new TypeError("JPEG quantization table is truncated")
		}

		const precision = specification >>> 4
		const identifier = specification & 0x0f
		if (precision > 1 || identifier > 3) {
			throw new TypeError("JPEG quantization table is invalid")
		}

		const coefficientBytes = precision === 0 ? 1 : 2
		for (let index = 0; index < 64; index += 1) {
			const coefficientOffset = offset + 1 + index * coefficientBytes
			const coefficient =
				coefficientBytes === 1
					? bytes[coefficientOffset]
					: readUint16(bytes, coefficientOffset)
			if (coefficient === 0 || coefficient === undefined) {
				throw new TypeError(
					"JPEG quantization coefficients must be greater than zero",
				)
			}
		}

		offset += 1 + coefficientBytes * 64
		if (offset > end) {
			throw new TypeError("JPEG quantization table is truncated")
		}
		result.add(identifier)
	}
}

function parseHuffmanTables(
	bytes: Uint8Array,
	offset: number,
	length: number,
	dcTables: Set<number>,
	acTables: Set<number>,
): void {
	const end = offset + length
	while (offset < end) {
		const specification = bytes[offset]
		if (specification === undefined || offset + 17 > end) {
			throw new TypeError("JPEG Huffman table is truncated")
		}

		const tableClass = specification >>> 4
		const identifier = specification & 0x0f
		if (tableClass > 1 || identifier > 3) {
			throw new TypeError("JPEG Huffman table is invalid")
		}

		let symbols = 0
		let remainingCodes = 1
		for (let index = 1; index <= 16; index += 1) {
			const count = bytes[offset + index] as number
			symbols += count
			remainingCodes = remainingCodes * 2 - count
			if (remainingCodes < 0) {
				throw new TypeError("JPEG Huffman table is oversubscribed")
			}
		}
		if (symbols === 0 || symbols > 256) {
			throw new TypeError("JPEG Huffman table has an invalid symbol count")
		}

		const valuesOffset = offset + 17
		offset = valuesOffset + symbols
		if (offset > end) {
			throw new TypeError("JPEG Huffman table is truncated")
		}

		for (let index = 0; index < symbols; index += 1) {
			const symbol = bytes[valuesOffset + index] as number
			if (tableClass === 0 && symbol > 11) {
				throw new TypeError("JPEG DC Huffman table contains an invalid symbol")
			}
			if (
				tableClass === 1 &&
				((symbol & 0x0f) > 10 ||
					((symbol & 0x0f) === 0 && symbol !== 0x00 && symbol !== 0xf0))
			) {
				throw new TypeError("JPEG AC Huffman table contains an invalid symbol")
			}
		}

		const tables = tableClass === 0 ? dcTables : acTables
		tables.add(identifier)
	}
}

function validateScanHeader(
	bytes: Uint8Array,
	payload: number,
	length: number,
	frameComponents: ReadonlyMap<number, number> | undefined,
	quantizationTables: ReadonlySet<number>,
	dcTables: ReadonlySet<number>,
	acTables: ReadonlySet<number>,
): void {
	const componentCount = bytes[payload]
	if (
		componentCount === undefined ||
		componentCount === 0 ||
		length !== 6 + componentCount * 2 ||
		frameComponents === undefined
	) {
		throw new TypeError("JPEG scan header is invalid")
	}

	for (let index = 0; index < componentCount; index += 1) {
		const component = bytes[payload + 1 + index * 2]
		const tableSelectors = bytes[payload + 2 + index * 2]
		const quantizationTable =
			component === undefined ? undefined : frameComponents.get(component)
		if (
			component === undefined ||
			tableSelectors === undefined ||
			quantizationTable === undefined ||
			!quantizationTables.has(quantizationTable) ||
			!dcTables.has(tableSelectors >>> 4) ||
			!acTables.has(tableSelectors & 0x0f)
		) {
			throw new TypeError(
				"JPEG scan references an undefined component or table",
			)
		}
	}

	const parameters = payload + 1 + componentCount * 2
	if (
		bytes[parameters] !== 0 ||
		bytes[parameters + 1] !== 63 ||
		bytes[parameters + 2] !== 0
	) {
		throw new TypeError("JPEG scan is not baseline sequential data")
	}
}

function strokeBuilder<T>(
	use: () => void,
	push: (op: StrokeOperation) => void,
	current: () => T,
): StrokeBuilder<T> {
	return {
		lineWidth(width: number): T {
			use()
			assertFinite(width, "PDF line width")
			if (width < 0) {
				throw new RangeError("PDF line width cannot be negative")
			}

			push(Object.freeze({ op: "lineWidth", width }))
			return current()
		},
		lineCap(cap: "butt" | "round" | "square"): T {
			use()
			if (cap !== "butt" && cap !== "round" && cap !== "square")
				throw new TypeError("Unknown PDF line cap")
			push(Object.freeze({ op: "lineCap", cap }))
			return current()
		},
	}
}
export function createTextContent(
	owner: symbol,
	callback: (text: PdfTextBuilder) => void,
	authored?: PdfTextContentRecord["authored"],
): PdfContent {
	assertOwner(owner)
	if (typeof callback !== "function") {
		throw new TypeError("A PDF text callback is required")
	}

	const operations: PdfTextOperation[] = []
	let active = true
	let currentFont: PdfFontRecord | undefined
	let currentSize = 0
	let builder: PdfTextBuilder
	const use = (): void => {
		if (!active) {
			throw new Error("A PDF text builder cannot be used outside its callback")
		}
	}

	builder = Object.freeze({
		...strokeBuilder(
			use,
			(op) => operations.push(op),
			() => builder,
		),
		...colorBuilder(
			use,
			(operation) => operations.push(operation),
			() => builder,
		),
		renderingMode(mode: 0 | 1 | 2 | 3): PdfTextBuilder {
			use()
			if (!Number.isInteger(mode) || mode < 0 || mode > 3)
				throw new RangeError(
					"PDF text rendering mode must be an integer from 0 through 3; clipping modes are unsupported",
				)
			operations.push(Object.freeze({ op: "renderingMode", mode }))
			return builder
		},
		font(font: PdfFont, size: number): PdfTextBuilder {
			use()
			const record = getFontRecord(font)
			assertOwnedBy(record.owner, owner, "font")
			assertPositiveFinite(size, "PDF font size")
			operations.push(Object.freeze({ op: "font", font, size }))
			currentFont = record
			currentSize = size
			return builder
		},
		moveText(x: number, y: number): PdfTextBuilder {
			use()
			assertFiniteNumbers("PDF text position", x, y)
			operations.push(Object.freeze({ op: "moveText", x, y }))
			return builder
		},
		setTextMatrix(
			a: number,
			b: number,
			c: number,
			d: number,
			e: number,
			f: number,
		): PdfTextBuilder {
			use()
			assertFiniteNumbers("PDF text matrix", a, b, c, d, e, f)
			operations.push(
				Object.freeze({
					op: "setTextMatrix",
					a,
					b,
					c,
					d,
					e,
					f,
				}),
			)
			return builder
		},
		leading(value: number): PdfTextBuilder {
			use()
			assertFinite(value, "PDF text leading")
			operations.push(Object.freeze({ op: "leading", value }))
			return builder
		},
		nextLine(): PdfTextBuilder {
			use()
			operations.push(Object.freeze({ op: "nextLine" }))
			return builder
		},
		show(value: string | PdfLiteralString): PdfTextBuilder {
			use()
			if (!currentFont) {
				throw new Error("PDF text requires a font before text can be shown")
			}
			if (
				typeof value === "string" &&
				(currentFont.baseFont === "Symbol" ||
					currentFont.baseFont === "ZapfDingbats")
			) {
				throw new TypeError(
					"Symbol and ZapfDingbats text must be supplied as an encoded PDF literal string",
				)
			}

			const frame = authored?.frame
			const source =
				frame && typeof value === "string" && value.includes("\u200b")
					? value
					: undefined
			const text =
				typeof value === "string"
					? literalString(
							encodeWinAnsi(source ? value.replaceAll("\u200b", "") : value),
						)
					: copyLiteralString(value)
			const offset =
				currentFont.baseFont && frame?.align && frame.align !== "left"
					? lineOffset(
							frame.width,
							frame.align,
							textAdvance(text.bytes, currentFont.baseFont, currentSize),
						)
					: 0
			operations.push(
				Object.freeze({
					op: "show",
					text,
					...(source && { source }),
					...(offset && { offset }),
				}),
			)
			return builder
		},
		characterSpacing(value: number): PdfTextBuilder {
			use()
			assertFinite(value, "PDF character spacing")
			operations.push(Object.freeze({ op: "characterSpacing", value }))
			return builder
		},
		wordSpacing(value: number): PdfTextBuilder {
			use()
			assertFinite(value, "PDF word spacing")
			operations.push(Object.freeze({ op: "wordSpacing", value }))
			return builder
		},
		horizontalScale(value: number): PdfTextBuilder {
			use()
			assertFinite(value, "PDF horizontal text scale")
			operations.push(Object.freeze({ op: "horizontalScale", value }))
			return builder
		},
		rise(value: number): PdfTextBuilder {
			use()
			assertFinite(value, "PDF text rise")
			operations.push(Object.freeze({ op: "rise", value }))
			return builder
		},
	})

	try {
		callback(builder)
	} finally {
		active = false
	}

	return createContentHandle(
		Object.freeze({
			owner,
			kind: "text",
			...(authored && { authored: Object.freeze(authored) }),
			operations: Object.freeze([...operations]),
		}),
	)
}

export function createGraphicsContent(
	owner: symbol,
	callback: (graphics: PdfGraphicsBuilder) => void,
	options?: { readonly name?: string },
): PdfContent {
	assertOwner(owner)
	if (typeof callback !== "function") {
		throw new TypeError("A PDF graphics callback is required")
	}

	const operations: PdfGraphicsOperation[] = []
	let active = true
	let builder: PdfGraphicsBuilder
	const use = (): void => {
		if (!active) {
			throw new Error(
				"A PDF graphics builder cannot be used outside its callback",
			)
		}
	}

	builder = Object.freeze({
		...strokeBuilder(
			use,
			(op) => operations.push(op),
			() => builder,
		),
		...colorBuilder(
			use,
			(operation) => operations.push(operation),
			() => builder,
		),
		concatMatrix(
			a: number,
			b: number,
			c: number,
			d: number,
			e: number,
			f: number,
		): PdfGraphicsBuilder {
			use()
			assertFiniteNumbers("PDF graphics matrix", a, b, c, d, e, f)
			operations.push(
				Object.freeze({
					op: "concatMatrix",
					a,
					b,
					c,
					d,
					e,
					f,
				}),
			)
			return builder
		},
		curveTo(
			x1: number,
			y1: number,
			x2: number,
			y2: number,
			x: number,
			y: number,
		): PdfGraphicsBuilder {
			use()
			const points = Object.freeze([x1, y1, x2, y2, x, y])
			assertFiniteNumbers("PDF cubic curve", ...points)
			operations.push(Object.freeze({ op: "curveTo", points }))
			return builder
		},
		moveTo(x: number, y: number): PdfGraphicsBuilder {
			use()
			assertFiniteNumbers("PDF path position", x, y)
			operations.push(Object.freeze({ op: "moveTo", x, y }))
			return builder
		},
		lineTo(x: number, y: number): PdfGraphicsBuilder {
			use()
			assertFiniteNumbers("PDF path position", x, y)
			operations.push(Object.freeze({ op: "lineTo", x, y }))
			return builder
		},
		rectangle(
			x: number,
			y: number,
			width: number,
			height: number,
		): PdfGraphicsBuilder {
			use()
			assertFiniteNumbers("PDF rectangle", x, y, width, height)
			operations.push(
				Object.freeze({
					op: "rectangle",
					x,
					y,
					width,
					height,
				}),
			)
			return builder
		},
		closePath(): PdfGraphicsBuilder {
			use()
			operations.push(Object.freeze({ op: "closePath" }))
			return builder
		},
		stroke(): PdfGraphicsBuilder {
			use()
			operations.push(Object.freeze({ op: "stroke" }))
			return builder
		},
		fill(rule?: "nonzero" | "evenodd"): PdfGraphicsBuilder {
			use()
			if (rule !== undefined && rule !== "nonzero" && rule !== "evenodd")
				throw new TypeError("Unknown PDF fill rule")
			operations.push(Object.freeze({ op: "fill", rule: rule ?? "nonzero" }))
			return builder
		},
		fillAndStroke(rule?: "nonzero" | "evenodd"): PdfGraphicsBuilder {
			use()
			if (rule !== undefined && rule !== "nonzero" && rule !== "evenodd")
				throw new TypeError("Unknown PDF fill rule")
			operations.push(
				Object.freeze({ op: "fillAndStroke", rule: rule ?? "nonzero" }),
			)
			return builder
		},
		drawImage(
			image: PdfImage,
			x: number,
			y: number,
			width: number,
			height: number,
		): PdfGraphicsBuilder {
			use()
			const record = getImageRecord(image)
			assertOwnedBy(record.owner, owner, "image")
			assertFiniteNumbers("PDF image placement", x, y)
			assertPositiveFinite(width, "PDF image display width")
			assertPositiveFinite(height, "PDF image display height")
			operations.push(
				Object.freeze({
					op: "drawImage",
					image,
					x,
					y,
					width,
					height,
				}),
			)
			return builder
		},
	})

	try {
		callback(builder)
	} finally {
		active = false
	}

	return createContentHandle(
		Object.freeze({
			owner,
			kind: "graphics",
			...options,
			operations: Object.freeze([...operations]),
		}),
	)
}

export function getFontRecord(font: PdfFont): PdfFontRecord {
	const record = fontRecords.get(font)
	if (record === undefined) {
		throw new TypeError("Unknown PDF font handle")
	}

	return record
}

export function getImageRecord(image: PdfImage): PdfImageRecord {
	const record = imageRecords.get(image)
	if (record === undefined) {
		throw new TypeError("Unknown PDF image handle")
	}

	return record
}

export function getContentRecord(content: PdfContent): PdfContentRecord {
	const record = contentRecords.get(content)
	if (record === undefined) {
		throw new TypeError("Unknown PDF content handle")
	}

	return record
}

function createContentHandle(record: PdfContentRecord): PdfContent {
	const content = Object.freeze({}) as PdfContent
	contentRecords.set(content, record)
	return content
}

export function encodeWinAnsi(value: string): Uint8Array {
	const bytes: number[] = []
	for (const character of value) {
		const codePoint = character.codePointAt(0)!

		if (codePoint <= 0x7f || (codePoint >= 0xa0 && codePoint <= 0xff)) {
			bytes.push(codePoint)
			continue
		}

		const byte = winAnsiSpecialCharacters.get(codePoint)
		if (byte === undefined) {
			throw new TypeError(
				`Character U+${codePoint
					.toString(16)
					.toUpperCase()
					.padStart(4, "0")} is not available in WinAnsiEncoding`,
			)
		}

		bytes.push(byte)
	}

	return Uint8Array.from(bytes)
}

function copyLiteralString(value: PdfLiteralString): PdfLiteralString {
	if (
		typeof value !== "object" ||
		value === null ||
		value.kind !== "literal-string" ||
		!(value.bytes instanceof Uint8Array)
	) {
		throw new TypeError("Expected a PDF literal string")
	}

	return literalString(value.bytes)
}

function assertOwner(owner: symbol): void {
	if (typeof owner !== "symbol") {
		throw new TypeError("A PDF builder owner must be a symbol")
	}
}

function assertOwnedBy(actual: symbol, expected: symbol, kind: string): void {
	if (actual !== expected) {
		throw new TypeError(`PDF ${kind} belongs to another document builder`)
	}
}

function assertFinite(value: number, description: string): void {
	if (!Number.isFinite(value)) {
		throw new TypeError(`${description} must be finite`)
	}
}

function assertFiniteNumbers(
	description: string,
	...values: readonly number[]
): void {
	for (const value of values) {
		assertFinite(value, description)
	}
}

function assertPositiveFinite(value: number, description: string): void {
	assertFinite(value, description)
	if (value <= 0) {
		throw new RangeError(`${description} must be greater than zero`)
	}
}
