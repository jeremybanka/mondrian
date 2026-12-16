// SPDX-License-Identifier: MPL-2.0
import { parseJpeg } from "../content.ts"
import { iccColorSpace } from "../icc.ts"
import { pdfValueName } from "../inspect.ts"
import type { PdfStream } from "../objects.ts"
import { isKind } from "../parser/syntax.ts"
import { imagePixelCount } from "../print-image.ts"
import { decodeJpegSamples } from "../print/jpeg-samples.ts"
import { formatPdfNumber } from "../syntax.ts"
import type { ArtworkItem, ArtworkPoint } from "./artwork.ts"
import { lines } from "./native-format.ts"
import type { Context } from "./pdf-operators.ts"

type Image = Extract<ArtworkItem, { kind: "image" }>

// A reused XObject can have many placements. Read and copy each source
// only once per conversion, before the native size check counts placements.
export class ImageSources {
	private cache = new WeakMap<object, Image["source"]>()
	get(key: object, load: () => Image["source"]) {
		const prior = this.cache.get(key)
		if (prior) return prior
		const data = load()
		this.cache.set(key, data)
		return data
	}
}

// Accept precisely the image dictionaries Mondrian emits. In particular,
// neither a Decode array nor a matte can be ignored when copying samples.
export function readImage(ctx: Context, s: PdfStream): Image["source"] {
	const { field, resolve, decode } = ctx
	const width = field(s, "Width"),
		height = field(s, "Height")
	if (typeof width !== "number" || typeof height !== "number")
		throw new TypeError("Missing image dimensions")
	const pixels = imagePixelCount(width, height)
	function validate(image: PdfStream) {
		if (
			field(image, "Width") !== width ||
			field(image, "Height") !== height ||
			field(image, "BitsPerComponent") !== 8 ||
			[
				"Decode",
				"DecodeParms",
				"Mask",
				"Matte",
				"ImageMask",
				"F",
				"OC",
				"Intent",
				"Alternates",
				"SMaskInData",
			].some((k) => field(image, k) !== undefined) ||
			field(image, "Interpolate")
		)
			throw new TypeError("Unsupported image attributes")
	}
	validate(s)
	const space = field(s, "ColorSpace")
	const mask = field(s, "SMask")
	if (pdfValueName(field(s, "Filter")) === "DCTDecode") {
		const jpeg = parseJpeg(s.data)
		if (
			mask ||
			jpeg.colorSpace !== pdfValueName(space) ||
			jpeg.width !== width ||
			jpeg.height !== height
		)
			throw new TypeError("JPEG dictionary does not match its samples")
		return Uint8Array.from(s.data)
	}
	let alpha: Uint8Array | undefined
	if (mask !== undefined) {
		if (
			!isKind(mask, "stream") ||
			pdfValueName(field(mask, "Subtype")) !== "Image" ||
			pdfValueName(field(mask, "ColorSpace")) !== "DeviceGray" ||
			field(mask, "SMask")
		)
			throw new TypeError("Unsupported image soft mask")
		validate(mask)
		alpha = decode(mask)
		if (alpha.length !== pixels)
			throw new TypeError("Invalid image alpha length")
	}
	const raw = { width, height, data: decode(s), ...(alpha ? { alpha } : {}) }
	if (pdfValueName(space) === "DeviceCMYK" && ctx.outputIntent)
		return { ...raw, destinationProfile: ctx.outputIntent.profile }
	if (
		isKind(space, "array") &&
		space.items.length === 2 &&
		pdfValueName(resolve(space.items[0])) === "ICCBased"
	) {
		const icc = resolve(space.items[1])
		if (
			isKind(icc, "stream") &&
			field(icc, "N") === 3 &&
			!field(icc, "Range")
		) {
			const sourceProfile = decode(icc)
			if (iccColorSpace(sourceProfile) === "RGB ")
				return { ...raw, sourceProfile }
		}
	}
	throw new TypeError("Unsupported image color space")
}

export function raster(
	item: Image,
	origin: ArtworkPoint,
	binary: Uint8Array[],
) {
	const source = item.source
	const jpeg = source instanceof Uint8Array ? parseJpeg(source) : undefined
	const { width: w, height: h } = source instanceof Uint8Array ? jpeg! : source
	const space =
		source instanceof Uint8Array
			? jpeg!.colorSpace
			: "sourceProfile" in source
				? "DeviceRGB"
				: "DeviceCMYK"
	const channels = { DeviceGray: 1, DeviceRGB: 3, DeviceCMYK: 4 }[space]
	const alpha = source instanceof Uint8Array ? undefined : source.alpha
	const samples =
		source instanceof Uint8Array
			? decodeJpegSamples(source, w, h, channels)
			: source.data
	// XI maps (column, -row) in image pixels. The PDF matrix maps the
	// unit square, whose top-left is (0, 1), into artboard points.
	const [a, b, c, d, e, f] = item.matrix
	const matrix =
		"[" +
		[a / w, b / w, c / h, d / h, e + c + origin[0], f + d + origin[1]]
			.map(formatPdfNumber)
			.join(" ") +
		"]"
	const flags = (channels === 1 ? 0 : channels - 2) + (alpha ? 16 : 0)
	binary.push(samples)
	if (alpha) binary.push(alpha)
	// BeginData counts XI, CRLF and the color plane. The alpha plane is
	// stored separately immediately after it. NUL slots are filled as bytes.
	return lines(
		"%AI5_File:",
		"%AI5_BeginRaster",
		"() 1 XG",
		"/" + space + " XN",
		[matrix, w, h, 0, "Xh"].join(" "),
		[
			matrix,
			0,
			0,
			w,
			h,
			w,
			h,
			8,
			channels,
			Number(!!alpha),
			flags,
			1,
			0,
			4,
			4,
			0,
			0,
		].join(" "),
		"%%BeginData: " + (samples.length + 4),
		"XI\r\n\0" + (alpha ? "\0" : "") + "%%EndData",
		"XH",
		"%AI5_EndRaster",
		"N",
	)
}
