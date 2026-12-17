// SPDX-License-Identifier: MPL-2.0
import {
	fillColor,
	paintState,
	type PdfColor,
	type PdfPaintState,
} from "../color.ts"

import {
	imagePixelCount,
	type PdfRgbImageData,
	type PdfCmykImageData,
	type PdfBlendingSpace,
	type PdfOutputIntent,
} from "../print-image.ts"
import { checkClip, type PdfPathGeometry } from "../authoring.ts"
import { checkAlignment } from "../text-layout.ts"
import { parseJpeg } from "../content.ts"
import type {
	PdfTextFrame,
	PdfMatrix,
	PdfPoint,
	PdfPathAnchor,
	PdfContour,
	PdfPaint,
} from "../authoring.ts"
export type ArtworkPoint = PdfPoint
export type ArtworkAnchor = PdfPathAnchor
export type ArtworkContour = PdfContour
export type ArtworkClip = PdfMatrix | PdfPathGeometry
export function isClipMatrix(clip: ArtworkClip): clip is PdfMatrix {
	return Array.isArray(clip)
}
type Paint = PdfPaint

type Flow =
	| { readonly flow: "fixed"; readonly fitFallback?: never }
	| {
			readonly flow: "reflow"
			/** Allow narrowing a frame to preserve reference breaks with a substitute font. */
			readonly fitFallback?: boolean
	  }

export interface ArtworkTextStyle {
	/** Illustrator PostScript name. Bind it explicitly to a PDF face for PDF output. */
	readonly font: string
	readonly size: number
	readonly fill: PdfColor
	/** CMYK and spot fills and strokes support independent mode 1 overprinting. */
	readonly paintState?: PdfPaintState
	/** Added space after each character and space, in points. */
	readonly characterSpacing?: number
	readonly wordSpacing?: number
	readonly horizontalScale?: number
	readonly rise?: number
	/** 0 fill, 1 stroke, 2 both, 3 invisible. */
	readonly renderingMode?: 0 | 1 | 2 | 3
	readonly strokeColor?: PdfColor
	/** In points, defaulting to 1 when a stroke is active. */
	readonly strokeWidth?: number
	/** Line cap on stroked glyphs. Defaults to butt. */
	readonly strokeCap?: "butt" | "round" | "square"
}
export interface ArtworkTextRun extends ArtworkTextStyle {
	/** Length in UTF-16 code units in the joined story, including U+200B. */
	readonly length: number
}
interface TypeStyle extends ArtworkTextStyle {
	/** Optional complete style runs covering the story, excluding its final return. */
	readonly runs?: readonly ArtworkTextRun[]
	/** Linear transform around the first baseline origin, in PDF coordinates. */
	readonly transform?: readonly [number, number, number, number]
	/** First baseline. */
	readonly at: ArtworkPoint
}

export type ArtworkItem = { readonly name?: string } & (
	| {
			readonly kind: "image"
			/** PDF unit square to artboard coordinates. */ readonly matrix: PdfMatrix
			/** Baseline JPEG bytes or eight-bit interleaved samples. */ readonly source:
				| Uint8Array
				| PdfRgbImageData
				| PdfCmykImageData
	  }
	| {
			readonly kind: "group"
			readonly items: readonly ArtworkItem[]
			/** A transformed unit square or unpainted closed contours in artboard coordinates. */
			readonly clip?: ArtworkClip
	  }
	| (Paint & {
			readonly kind: "rectangle"
			readonly at: ArtworkPoint
			readonly width: number
			readonly height: number
	  })
	| (Paint & PdfPathGeometry & { readonly kind: "path" })
	| (TypeStyle & { readonly kind: "pointText"; readonly text: string })
	| (TypeStyle &
			Flow & {
				readonly kind: "areaText"
				/** Paragraph alignment within the frame. The baseline origin stays at its left edge. */
				readonly align?: NonNullable<PdfTextFrame["align"]>
				/** Reflow joins with a space unless the preceding line ends in U+200B. Fixed uses hard returns. */
				readonly lines: readonly string[]
				readonly leading: number
				readonly width: number
				readonly height: number
				/** Distance from the frame top to the first baseline. */
				readonly firstBaseline: number
			})
)

export interface ArtworkLayer {
	readonly name: string
	readonly visible?: boolean
	/** Illustrator editing lock. */
	readonly locked?: boolean
	/** Back to front. Groups inherit the zero-based artboard of their outermost item. */
	readonly items: readonly (ArtworkItem & { readonly artboard?: number })[]
}

export interface ArtworkDocument {
	readonly outputIntent?: PdfOutputIntent
	readonly blendingSpace?: PdfBlendingSpace
	readonly artboards: readonly {
		readonly name: string
		readonly width: number
		readonly height: number
	}[]
	/** Back to front, shared across artboards. */
	readonly layers: readonly ArtworkLayer[]
}

export function lineSeparator(flow: Flow["flow"], line: string) {
	return flow === "fixed" ? "\r" : line.endsWith("\u200b") ? "" : " "
}

export function areaStory(frame: Extract<ArtworkItem, { kind: "areaText" }>) {
	return frame.lines
		.map((line, i) =>
			i ? lineSeparator(frame.flow, frame.lines[i - 1]!) + line : line,
		)
		.join("")
}

function check(
	condition: boolean,
	path: string,
	expected: string,
): asserts condition {
	if (!condition) throw new TypeError(`${path}: expected ${expected}`)
}

function label(value: string, path: string) {
	check(
		typeof value === "string" &&
			value.trim().length > 0 &&
			!value.includes("\0"),
		path,
		"a nonempty string without NUL",
	)
}

function positive(value: number, path: string) {
	check(Number.isFinite(value) && value > 0, path, "a positive finite number")
}

function entries<T>(values: readonly T[], path: string, minimum = 0) {
	check(
		Array.isArray(values) && values.length >= minimum,
		path,
		minimum ? `at least ${minimum} entries` : "an array",
	)
	return values.entries()
}

function point(value: ArtworkPoint, path: string) {
	check(
		Array.isArray(value) &&
			value.length === 2 &&
			Number.isFinite(value[0]) &&
			Number.isFinite(value[1]),
		path,
		"two finite coordinates",
	)
}

function color(value: PdfColor, path: string) {
	try {
		fillColor(value)
	} catch (cause) {
		throw new TypeError(path + ": invalid color", { cause })
	}
}

function validateContour(item: ArtworkContour, path: string) {
	check(typeof item.closed === "boolean", path + ".closed", "a boolean")
	for (const [i, anchor] of entries(item.points, path + ".points", 2)) {
		const key = `${path}.points[${i}]`
		point(anchor?.at, key + ".at")
		if (anchor.incoming !== undefined) point(anchor.incoming, key + ".incoming")
		if (anchor.outgoing !== undefined) point(anchor.outgoing, key + ".outgoing")
	}
}

function validateStyle(style: ArtworkTextStyle, path: string) {
	label(style.font, path + ".font")
	positive(style.size, path + ".size")
	color(style.fill, path + ".fill")
	if (style.strokeCap !== undefined)
		check(
			!!style.strokeColor &&
				["butt", "round", "square"].includes(style.strokeCap),
			path + ".strokeCap",
			"a butt, round or square cap on a text stroke",
		)
	if (style.strokeWidth !== undefined) {
		check(!!style.strokeColor, path, "a stroke color for the text stroke width")
		positive(style.strokeWidth, path + ".strokeWidth")
		check(
			// Tolerate floating point noise from a uniform scale, never a hairline.
			Math.abs(Number(style.strokeWidth.toFixed(5)) - style.strokeWidth) <=
				Number.EPSILON * style.strokeWidth * 4,
			path,
			"text stroke width representable to five decimal places",
		)
	}
	if (style.strokeColor) color(style.strokeColor, path + ".strokeColor")
	const state = style.paintState
	if (state) paintState(state)
	for (const [ink, overprint] of [
		[
			style.fill,
			state?.fillOverprint &&
				(!style.renderingMode || style.renderingMode === 2),
		],
		[style.strokeColor, state?.strokeOverprint],
	] as const) {
		if (!ink) continue
		if (ink.space === "Separation") {
			const { zero, full, exponent, sourceProfile } = ink.ink.tintTransform
			check(
				full.space !== "DeviceGray" &&
					!sourceProfile &&
					exponent === 1 &&
					zero.components.every(
						(c) => c === (full.space === "DeviceRGB" ? 1 : 0),
					),
				path,
				"a linear paper-to-CMYK or paper-to-RGB spot tint on live text",
			)
		}
		if (overprint)
			check(
				state?.overprintMode === 1 &&
					(ink.space === "DeviceCMYK" || ink.space === "Separation"),
				path,
				"mode 1 overprint on CMYK or spot text paint",
			)
	}
	for (const key of ["rise", "characterSpacing", "wordSpacing"] as const)
		if (style[key] !== undefined)
			check(Number.isFinite(style[key]), path + "." + key, "a finite number")
	if (style.horizontalScale !== undefined) {
		positive(style.horizontalScale, path + ".horizontalScale")
		if (style.strokeColor) {
			const factor = style.horizontalScale / 100
			check(
				factor > 0 &&
					Math.abs(Number(factor.toFixed(5)) - factor) <=
						Number.EPSILON * factor * 4,
				path + ".horizontalScale",
				"a text stroke scale factor representable to five decimal places",
			)
		}
	}
	const mode = style.renderingMode ?? 0
	check(
		[0, 1, 2, 3].includes(mode) &&
			(mode === 1 || mode === 2) === !!style.strokeColor,
		path,
		"a valid rendering mode and matching stroke color",
	)
}

function validateItem(item: ArtworkItem, path: string, depth: number) {
	check(depth < 64, path, "fewer than 64 nested groups")
	check(item !== null && typeof item === "object", path, "an artwork item")
	if (item.name !== undefined) label(item.name, path + ".name")
	if (depth && "artboard" in item)
		throw new TypeError(path + ": nested artwork inherits its artboard")
	switch (item.kind) {
		case "image": {
			const [a, b, c, d] = item.matrix
			check(
				item.matrix.length === 6 &&
					item.matrix.every(Number.isFinite) &&
					Math.abs(a * d - b * c) > 1e-10,
				path,
				"an invertible image placement",
			)
			const src = item.source
			if (src instanceof Uint8Array) {
				parseJpeg(src)
				return
			}
			const n = imagePixelCount(src.width, src.height)
			check(
				src.data instanceof Uint8Array &&
					src.data.length === n * ("sourceProfile" in src ? 3 : 4),
				path,
				"complete image samples",
			)
			if (src.alpha !== undefined)
				check(
					src.alpha instanceof Uint8Array && src.alpha.length === n,
					path,
					"one alpha byte per pixel",
				)
			return
		}
		case "group":
			if (item.clip !== undefined && !isClipMatrix(item.clip)) {
				checkClip(item.clip)
			} else if (item.clip) {
				const [a, b, c, d] = item.clip
				check(
					item.clip.length === 6 &&
						Array.from(item.clip).every(Number.isFinite) &&
						Math.abs(a * d - b * c) > 1e-10,
					path + ".clip",
					"an invertible clipping rectangle",
				)
			}
			for (const [i, child] of entries(item.items, path + ".items"))
				validateItem(child, `${path}.items[${i}]`, depth + 1)
			return
		case "areaText":
		case "pointText": {
			point(item.at, path + ".at")
			validateStyle(item, path)
			if (item.transform) {
				const [a, b, c, d] = item.transform
				check(
					item.transform.length === 4 &&
						item.transform.every(Number.isFinite) &&
						Math.abs(a * d - b * c) > 1e-10,
					path + ".transform",
					"an invertible text transform",
				)
			}
			const lines = item.kind === "pointText" ? [item.text] : item.lines
			check(
				Array.isArray(lines) &&
					lines.length > 0 &&
					Array.from(lines).every(
						(line) =>
							typeof line === "string" &&
							!/[\r\n]/u.test(line) &&
							!line.includes("\0"),
					),
				path,
				"individual text lines without line breaks or NUL",
			)
			if (item.runs) {
				let count = 0
				for (const [i, run] of entries(item.runs, path + ".runs", 1)) {
					validateStyle(run, path + ".runs[" + i + "]")
					check(
						Number.isSafeInteger(run.length) && run.length > 0,
						path,
						"positive run lengths",
					)
					count += run.length
				}
				const story = item.kind === "areaText" ? areaStory(item) : item.text
				check(count === story.length, path, "runs covering all text")
			}
			if (
				item.transform &&
				(item.strokeColor || item.runs?.some((run) => run.strokeColor))
			) {
				// The native frame transforms the pen too. Only an isometry
				// preserves the width after folding uniform scale into type size.
				const [a, b, c, d] = item.transform
				check(
					Math.abs(Math.hypot(a, b) - 1) <= 1e-10 &&
						Math.abs(Math.hypot(c, d) - 1) <= 1e-10 &&
						Math.abs(a * c + b * d) <= 1e-10,
					path + ".transform",
					"a rotation or reflection for stroked text after scaling the font",
				)
			}
			if (item.kind === "areaText") {
				checkAlignment(item.align)
				check(
					item.flow === "reflow" || item.flow === "fixed",
					path + ".flow",
					"reflow or fixed",
				)
				check(
					item.fitFallback === undefined ||
						(typeof item.fitFallback === "boolean" && item.flow === "reflow"),
					path + ".fitFallback",
					"a boolean on reflow frames",
				)
				positive(item.width, path + ".width")
				positive(item.height, path + ".height")
				positive(item.firstBaseline, path + ".firstBaseline")
				positive(item.leading, path + ".leading")
				check(
					item.firstBaseline + (lines.length - 1) * item.leading < item.height,
					path + ".height",
					"all baselines within the frame",
				)
			}
			return
		}
		case "rectangle":
			point(item.at, path + ".at")
			positive(item.width, path + ".width")
			positive(item.height, path + ".height")
			break
		case "path":
			check(
				item.fillRule === undefined ||
					item.fillRule === "nonzero" ||
					item.fillRule === "evenodd",
				path + ".fillRule",
				"nonzero or evenodd",
			)
			validateContour(item, path)
			if (item.subpaths !== undefined)
				for (const [i, subpath] of entries(item.subpaths, path + ".subpaths"))
					validateContour(subpath, path + ".subpaths[" + i + "]")
			break
		default:
			throw new TypeError(path + ": unsupported artwork kind")
	}
	check(
		item.stroke !== undefined || item.fill !== undefined,
		path,
		"a fill or stroke",
	)
	if (item.paintState) paintState(item.paintState)
	if (item.fill !== undefined) color(item.fill, path + ".fill")
	if (item.stroke !== undefined) {
		color(item.stroke?.color, path + ".stroke.color")
		positive(item.stroke.width, path + ".stroke.width")
		const cap = item.stroke.cap
		check(
			cap === undefined ||
				cap === "butt" ||
				cap === "round" ||
				cap === "square",
			path + ".stroke.cap",
			"butt, round or square",
		)
	}
}

export function validateArtwork(document: ArtworkDocument) {
	for (const [i, board] of entries(document?.artboards, "artboards", 1)) {
		label(board?.name, `artboards[${i}].name`)
		positive(board.width, `artboards[${i}].width`)
		positive(board.height, `artboards[${i}].height`)
	}
	for (const [i, layer] of entries(document.layers, "layers", 1)) {
		const key = `layers[${i}]`
		label(layer?.name, key + ".name")
		for (const flag of ["visible", "locked"] as const)
			check(
				layer[flag] === undefined || typeof layer[flag] === "boolean",
				key + "." + flag,
				"a boolean",
			)
		for (const [j, item] of entries(layer.items, key + ".items")) {
			const path = `${key}.items[${j}]`
			validateItem(item, path, 0)
			if (item.artboard !== undefined)
				check(
					Number.isInteger(item.artboard) &&
						item.artboard >= 0 &&
						item.artboard < document.artboards.length,
					path + ".artboard",
					"an existing artboard index",
				)
		}
	}
}
