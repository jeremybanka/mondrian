// SPDX-License-Identifier: MPL-2.0
// Load only the sfnt parser. WOFF, collections and their decoders are unused.
import { create, registerFormat } from "fontkit/core"
import { TTFFont } from "fontkit/formats/TTFFont"
registerFormat(TTFFont)
export function openFont(bytes: Uint8Array) {
	const font = create(bytes)
	if (font.type !== "TTF") throw new TypeError("Expected a single sfnt font")
	return font
}
