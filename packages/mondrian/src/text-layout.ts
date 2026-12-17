// SPDX-License-Identifier: MPL-2.0
import type { PdfTextFrame } from "./authoring.ts"
import type { StandardFontName } from "./content.ts"
import { standardWidths } from "./standard-widths.ts"

export function checkAlignment(align: PdfTextFrame["align"]) {
	if (
		align !== undefined &&
		align !== "left" &&
		align !== "center" &&
		align !== "right"
	)
		throw new TypeError("Expected text alignment left, center or right")
}

export function lineOffset(
	width: number,
	align: "center" | "right",
	advance: number,
) {
	return (width - advance) / (align === "center" ? 2 : 1)
}

// Measure what PDF actually paints, using the selected PDF face, never an
// installed substitute. Tc and Tw are in text space and scale with Tz.
export function textAdvance(
	bytes: Uint8Array,
	face: StandardFontName,
	size: number,
	characterSpacing = 0,
	wordSpacing = 0,
	horizontalScale = 100,
) {
	if (face === "Symbol" || face === "ZapfDingbats")
		throw new TypeError("Aligned text requires a standard WinAnsi font")
	const widths = standardWidths[face]
	let units = 0,
		spaces = 0
	for (const byte of bytes) {
		const width = widths[byte - 32]
		if (!width)
			throw new TypeError("Cannot measure an undefined WinAnsi character")
		units += width
		if (byte === 32) spaces++
	}
	return (
		((units * size) / 1000 +
			bytes.length * characterSpacing +
			spaces * wordSpacing) *
		(horizontalScale / 100)
	)
}
