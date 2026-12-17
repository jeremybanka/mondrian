// SPDX-License-Identifier: MPL-2.0
import type { StandardFontName } from "../content.ts"
import { checkFont, type IllustratorFont } from "./embedded-font.ts"

// WinAnsi faces have metric-compatible TrueType counterparts. Keep the
// PostScript names explicit. Symbol and Dingbats need different charmaps.
type Face = Exclude<StandardFontName, "Symbol" | "ZapfDingbats">
export type FontBindings = Readonly<Record<string, Face | IllustratorFont>>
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

function missingFont(font: string) {
	return new TypeError(
		'No public PDF face for "' +
			font +
			'". Provide a standard substitute in options.fonts or bind an embedded face.',
	)
}

export function publicFace(
	font: string,
	bindings?: FontBindings,
): StandardFontName | IllustratorFont {
	if (bindings && Object.hasOwn(bindings, font)) {
		const face = bindings[font]!
		if (typeof face === "object" && face) return checkFont(font, face)
		if (!Object.hasOwn(installedFonts, face))
			throw new TypeError(
				"Expected a WinAnsi standard PDF substitute or loaded font for " + font,
			)
		return face
	}
	if (font === "Symbol" || font === "ZapfDingbats") return font
	if (!Object.hasOwn(installedFonts, font)) throw missingFont(font)
	return font as Face
}

// A binding names an exact installed face, even when its name is also
// a PDF alias. These tokens appear unescaped in the DSC font lists.
// https://learn.microsoft.com/en-us/typography/opentype/spec/name#name-ids
export function editableName(font: string, bindings?: FontBindings) {
	if (font === "Symbol" || font === "ZapfDingbats")
		throw new TypeError("Unsupported editable font " + font)
	if (bindings && Object.hasOwn(bindings, font)) {
		if (!/^[!-~]{1,63}$/u.test(font) || /[[\](){}<>/%]/u.test(font))
			throw new TypeError(
				"Invalid PostScript font name: " + JSON.stringify(font),
			)
		return font
	}
	const name = installedName(font)
	if (!Object.hasOwn(proofFonts, name)) throw missingFont(font)
	return name
}
