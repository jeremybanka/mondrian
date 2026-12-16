// SPDX-License-Identifier: MPL-2.0
import type { StandardFontName } from "../content.ts"

// WinAnsi faces have metric-compatible TrueType counterparts. Keep the
// PostScript names explicit. Symbol and Dingbats need different charmaps.
type Face = Exclude<StandardFontName, "Symbol" | "ZapfDingbats">
export const installedFonts: Record<Face, string> = {
	Helvetica: "ArialMT",
	"Helvetica-Bold": "Arial-BoldMT",
	"Helvetica-Oblique": "Arial-ItalicMT",
	"Helvetica-BoldOblique": "Arial-BoldItalicMT",
	"Times-Roman": "TimesNewRomanPSMT",
	"Times-Bold": "TimesNewRomanPS-BoldMT",
	"Times-Italic": "TimesNewRomanPS-ItalicMT",
	"Times-BoldItalic": "TimesNewRomanPS-BoldItalicMT",
	Courier: "CourierNewPSMT",
	"Courier-Bold": "CourierNewPS-BoldMT",
	"Courier-Oblique": "CourierNewPS-ItalicMT",
	"Courier-BoldOblique": "CourierNewPS-BoldItalicMT",
}
export const proofFonts = Object.fromEntries(
	Object.entries(installedFonts).map(([pdf, ps]) => [ps, pdf]),
) as Record<string, Face>
export function installedName(font: string) {
	return Object.hasOwn(installedFonts, font)
		? installedFonts[font as Face]
		: font
}
