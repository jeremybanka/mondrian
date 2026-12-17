// SPDX-License-Identifier: MPL-2.0
import { iccColorSpace } from "./icc.ts"
import {
	imagePixelCount,
	type PdfRenderingIntent,
	type PdfRgbImageData,
} from "./print-image.ts"

export function validateRgbImage(input: PdfRgbImageData) {
	const pixels = imagePixelCount(input.width, input.height)
	if (!(input.data instanceof Uint8Array) || input.data.length !== pixels * 3)
		throw new TypeError("RGB data must contain three bytes per pixel")
	if (iccColorSpace(input.sourceProfile) !== "RGB ")
		throw new TypeError("RGB images require an RGB source ICC profile")
	if (
		input.alpha !== undefined &&
		(!(input.alpha instanceof Uint8Array) || input.alpha.length !== pixels)
	)
		throw new TypeError("Image alpha must contain one byte per pixel")
	if (input.renderingIntent !== undefined) pdfIntent(input.renderingIntent)
}

export function pdfIntent(intent: PdfRenderingIntent): string {
	const names = {
		perceptual: "Perceptual",
		"relative-colorimetric": "RelativeColorimetric",
		saturation: "Saturation",
		"absolute-colorimetric": "AbsoluteColorimetric",
	}
	if (!Object.hasOwn(names, intent))
		throw new TypeError("Unsupported rendering intent")
	return names[intent]
}
