// SPDX-License-Identifier: MPL-2.0
import {
	cmyk,
	type PdfColor,
	type PdfProcessColor,
	type PdfSeparationColor,
} from "../color.ts"
import { textString } from "../objects.ts"
import { editableName, type FontBindings } from "./fonts.ts"
import type { ArtworkItem, ArtworkTextStyle } from "./artwork.ts"
import { formatPdfNumber as point } from "../syntax.ts"
import { lines, uuid } from "./native-format.ts"

export type TextFrame = Extract<ArtworkItem, { kind: "areaText" | "pointText" }>

// AI11 engine data is a sequence of numeric-key dictionaries with typed
// scalar tokens. Keep field order, UTF-16 string bytes and real numbers intact.
type Value = string | readonly Value[] | Dict
type Dict = Map<number, Value>
function fields(...pairs: [number, Value][]): Dict {
	return new Map(pairs)
}
function print(v: Value, top = false): string {
	if (typeof v === "string") return v
	if (!(v instanceof Map)) return "[ " + v.map((x) => print(x)).join(" ") + " ]"
	const tokens = [...v].map(([k, x]) => "/" + k + " " + print(x)).join(" ")
	return top ? " " + tokens : "<< " + tokens + " >>"
}
function encode85(data: string) {
	let str = ""
	for (let i = 0; i < data.length; i += 4) {
		const size = Math.min(4, data.length - i)
		let n = 0,
			out = ""
		for (let j = 0; j < 4; j++)
			n = n * 256 + (j < size ? data.charCodeAt(i + j) : 0)
		if (size === 4 && n === 0) {
			str += "z"
			continue
		}
		for (let j = 0; j < 5; j++) {
			out = String.fromCharCode((n % 85) + 33) + out
			n = Math.floor(n / 85)
		}
		str += out.slice(0, size + 1)
	}
	return str
		.match(/.{1,100}/gu)!
		.map((s) => "%" + s)
		.join("\r")
}
// AI11 serializes reals with short fractional parts. Arithmetic such as
// 12 * 1.2 must not leak long floating-point tails into the engine data.
function real(n: number) {
	const rounded = Number(n.toFixed(5))
	return Number.isInteger(rounded) ? point(rounded) + ".0" : point(rounded)
}

function utf(value: string) {
	let encoded = ""
	for (const byte of textString(value).bytes)
		encoded += String.fromCharCode(byte)
	return "(" + encoded.replace(/[()\\]/gu, "\\$&") + ")"
}
const ref = (i: number) => fields([0, String(i)])
const resource = (data: Value) =>
	fields([0, [fields([0, data])]], [1, [ref(0)]])
const version = fields([0, "7"], [1, "11"], [2, "0"], [3, utf("Illustrator")])
const id = (key: string) => "(" + uuid("mondrian/text/" + key) + ")"
const paint = (color: PdfProcessColor) =>
	fields(
		[99, "/SimplePaint"],
		[
			0,
			fields(
				[0, { DeviceGray: "0", DeviceRGB: "1", DeviceCMYK: "2" }[color.space]],
				[1, ["1.0", ...color.components.map(real)]],
			),
		],
	)

type SpotName = (color: PdfSeparationColor) => string

// AI11 uses a known style for the live ink and a tinted process fallback
// in the character data. The reference is a UTF-16 style name, not the ink.
function characterPaint(color: PdfColor, name: SpotName) {
	if (color.space !== "Separation") return paint(color)
	const { zero, full } = color.ink.tintTransform
	// Paper is zero ink in CMYK and white (all ones) in RGB.
	const alternate = full.components.map((c, i) =>
		real(zero.components[i]! + (c - zero.components[i]!) * color.tint),
	)
	return fields(
		[99, "/CAITextPaint"],
		[5, utf(name(color))],
		[
			0,
			fields(
				[0, full.space === "DeviceRGB" ? "1" : "2"],
				[1, ["1.0", ...alternate]],
			),
		],
	)
}
function storyOf(frame: TextFrame) {
	const text =
		frame.kind === "areaText"
			? frame.lines.join(frame.flow === "fixed" ? "\r" : " ")
			: frame.text
	if (!text.trim())
		throw new TypeError("Editable Illustrator text must be nonempty")
	return text + "\r"
}
function corners(
	frame: Extract<TextFrame, { kind: "areaText" }>,
	height: number,
) {
	const x = frame.at[0],
		y = height - frame.at[1] - frame.firstBaseline
	const r = x + frame.width,
		b = y + frame.height
	return [
		[r, b],
		[x, b],
		[x, y],
		[r, y],
		[r, b],
	] as const
}
function textMatrix(frame: TextFrame, x: number, y: number) {
	const [a, b, c, d] = frame.transform ?? [1, 0, 0, 1]
	// Conjugate the linear part by the Y flip, holding the baseline fixed.
	return [a, -b, -c, d, x - a * x + c * y, y + b * x - d * y].map(real)
}
function boundary(
	frame: Extract<TextFrame, { kind: "areaText" }>,
	height: number,
) {
	const [a, b, c, d] = frame.transform ?? [1, 0, 0, 1]
	const [x, y] = frame.at
	return corners(frame, height).map(([u, v]) => {
		const dx = u - x,
			dy = height - v - y
		return [x + a * dx + c * dy, y - height + b * dx + d * dy] as const
	})
}
// The text engine uses canvas coordinates with Y down. The editable path
// below is relative to the artboard's top left with Y up.
function geometry(frame: TextFrame, index: number, w: number, h: number) {
	const ox = 8191 - w / 2,
		oy = 8191 - h / 2
	const key = id("frame/" + index)
	const matrix = textMatrix(frame, ox + frame.at[0], oy + h - frame.at[1])
	if (frame.kind === "pointText")
		return fields(
			[97, key],
			[0, [real(ox + frame.at[0]), real(oy + h - frame.at[1])]],
			[2, fields([2, matrix])],
		)
	const pts = corners(frame, h)
	const chain = pts
		.slice(1)
		.flatMap((end, i) => [pts[i]!, pts[i]!, end, end])
		.flatMap(([x, y]) => [real(ox + x), real(oy + y)])
	return fields(
		[97, key],
		[1, fields([0, chain])],
		[
			2,
			fields(
				[0, "1"],
				[2, matrix],
				[7, "18.0"],
				[8, "18.0"],
				[10, fields([0, "0"], [1, real(frame.firstBaseline)])],
			),
		],
	)
}
export function textFrame(
	frame: TextFrame,
	index: number,
	height: number,
	uid: string,
) {
	const style = ["0 1 0 0 0 Xy", "0 J 0 j 1 w 10 M []0 d", "0 XR"]
	const path =
		frame.kind === "areaText"
			? [
					"/Art :",
					"X=",
					"1 Ap",
					"4 As",
					...style,
					...boundary(frame, height).map(
						([x, y], i) => point(x) + " " + point(y) + (i ? " L" : " m"),
					),
					"n",
					"X+",
					"; /ConfiningPath ,",
				]
			: []
	return lines(
		"/AI11Text :",
		"0 /FreeUndo ,",
		"0 /FrameIndex ,",
		index + " /StoryIndex ,",
		...path,
		"2 /TextAntialiasing ,",
		";",
		"",
		"%_/ArtDictionary :",
		"%_(" +
			uuid(index + "/" + storyOf(frame)) +
			") /UnicodeString (AI24 TextStoryRawDataUUID) ,",
		uid,
		"%_;",
		"%_",
		...(frame.kind === "pointText" ? style : []),
		"0 0 Xd",
		"6 () XW",
	)
}
const leading = (f: TextFrame) =>
	f.kind === "areaText" ? f.leading : f.size * 1.2

// Keep source-style indices and deduplicate the resolved native names.
// The header, font resources and story runs must agree on this order.
export function textFonts(
	frames: readonly TextFrame[],
	bindings?: FontBindings,
) {
	const names = new Map<string, number>()
	const indices = new Map<string, number>()
	for (const frame of frames)
		for (const { font } of [frame, ...(frame.runs ?? [])]) {
			if (indices.has(font)) continue
			const name = editableName(font, bindings)
			if (!names.has(name)) names.set(name, names.size)
			indices.set(font, names.get(name)!)
		}
	return { names: [...names.keys()], indices }
}

// One unthreaded frame per story. No glyph cache or explicit soft breaks.
// Illustrator composes the paragraph on open using the installed font.
function storyData(
	frame: TextFrame,
	index: number,
	fonts: Map<string, number>,
	spotName: SpotName,
) {
	const story = storyOf(frame)
	function run(style: Dict, length: number) {
		return fields([0, fields([0, style])], [1, String(length)])
	}
	const paragraphs = story
		.slice(0, -1)
		.split("\r")
		.map((text, i) =>
			run(
				fields(
					[97, id("paragraph-run/" + index + "/" + i)],
					[0, utf("")],
					[5, fields([0, "0"], [33, "0"], [35, "0"])],
					[6, "0"],
				),
				text.length + 1,
			),
		)
	const characters: Dict[] = []
	function character(style: ArtworkTextStyle, length: number, spacing: number) {
		const tracking = (spacing * 1000) / style.size
		if (
			Math.abs(tracking - Math.round(tracking)) > 1e-7 ||
			Math.abs(tracking) > 10000
		)
			throw new TypeError(
				"Text spacing must be representable as whole thousandths of an em",
			)
		const features = fields(
			[0, String(fonts.get(style.font)!)],
			[1, real(style.size)],
			[4, "false"],
			[5, real(leading(frame))],
			[53, characterPaint(style.fill, spotName)],
			[92, "0.0"],
		)
		if (style.fill.space === "Separation") features.set(56, "true")
		if (
			style.paintState?.fillOverprint &&
			(!style.renderingMode || style.renderingMode === 2)
		) {
			features.set(59, "true")
			features.set(91, "0")
		}
		if (style.horizontalScale !== undefined)
			features.set(6, real(style.horizontalScale / 100))
		if (tracking) features.set(8, String(Math.round(tracking)))
		if (style.rise) features.set(9, real(style.rise))
		if (style.renderingMode) {
			features.set(56, String(style.renderingMode === 2))
			features.set(57, String(!!style.strokeColor))
			if (style.strokeColor) {
				// The stroke references the same fill-based known style as a glyph fill.
				features.set(54, characterPaint(style.strokeColor, spotName))
				if (style.paintState?.strokeOverprint) features.set(60, "true")
				if (style.strokeCap)
					features.set(
						61,
						String({ butt: 0, round: 1, square: 2 }[style.strokeCap]),
					)
				features.set(63, real(style.strokeWidth ?? 1))
			}
		}
		characters.push(
			run(
				fields(
					[97, id("character-run/" + index + "/" + characters.length)],
					[0, utf("")],
					[5, "0"],
					[6, features],
				),
				length,
			),
		)
	}
	let start = 0
	for (const style of frame.runs ?? [{ ...frame, length: story.length - 1 }]) {
		const end = start + style.length
		const spacing = style.characterSpacing ?? 0
		// PDF Tw affects only literal spaces. Split the style, never the story.
		while (start < end) {
			const space = story[start] === " "
			let stop = end
			if (style.wordSpacing) {
				stop = start + 1
				while (stop < end && (story[stop] === " ") === space) stop++
			}
			character(
				style,
				stop - start + Number(stop === story.length - 1),
				spacing + (space ? (style.wordSpacing ?? 0) : 0),
			)
			start = stop
		}
	}
	const content = fields(
		[0, utf(story)],
		[5, fields([0, paragraphs])],
		[6, fields([0, characters])],
		[10, fields([0, "4"], [2, "true"])],
	)
	const link = fields([4, version], [0, [ref(index)]])
	return fields([0, content], [1, link])
}
export function textDocument(
	frames: readonly TextFrame[],
	width: number,
	height: number,
	fonts: ReturnType<typeof textFonts>,
	spotName: SpotName,
) {
	const frame = frames[0]!
	const fontSet = fields(
		[
			0,
			fonts.names.map((name) =>
				fields([
					0,
					fields(
						[99, "/CoolTypeFont"],
						[97, id(name)],
						[0, fields([0, utf(name)], [2, "1"])],
					),
				]),
			),
		],
		[1, [ref(0)]],
	)
	const fill = paint(
		frame.fill.space === "Separation" ? cmyk(0, 0, 0, 1) : frame.fill,
	)
	const normalChar = fields(
		[0, "0"],
		[1, real(frame.size)],
		[4, "false"],
		[5, real(leading(frame))],
		[6, "1.0"],
		[7, "1.0"],
		[53, fill],
		[54, fill],
		[55, fields([99, "/CAITextBlender"])],
		[56, "true"],
		[57, "false"],
		[92, "0.0"],
	)
	function paragraphStyle(area: boolean) {
		const style = fields(
			[0, "0"],
			[1, "0.0"],
			[2, "0.0"],
			[3, "0.0"],
			[4, "0.0"],
			[5, "0.0"],
			[9, "false"],
		)
		// T101 and the M157 single-field control isolate this default in the
		// named style. Omitting it prompted on first edit of M115 in 31.0.1.
		if (area) style.set(29, "false")
		return style.set(33, "0").set(35, "0")
	}
	const resources = fields(
		[1, fontSet],
		[
			5,
			resource(
				fields(
					[97, id("character")],
					[0, utf("[Normal Character Style]")],
					[6, normalChar],
				),
			),
		],
		[
			6,
			resource(
				fields(
					[97, id("paragraph")],
					[0, utf("[Normal Paragraph Style]")],
					[5, paragraphStyle(frames.some((it) => it.kind === "areaText"))],
				),
			),
		],
		[
			8,
			fields([
				0,
				frames.map((it, i) => fields([0, geometry(it, i, width, height)])),
			]),
		],
	)
	const settings = fields(
		[1, "0"],
		[2, "0"],
		[3, ".583"],
		[4, ".333"],
		[5, ".583"],
		[6, ".333"],
		[7, ".7"],
		[8, "true"],
		[11, "6"],
		[15, fields([0, utf("Hunspell")])],
		[16, "true"],
		[17, "0"],
	)
	const document = fields(
		[4, version],
		[0, settings],
		[1, frames.map((it, i) => storyData(it, i, fonts.indices, spotName))],
		[2, normalChar],
		[3, paragraphStyle(false)],
	)
	const root = fields([98, fields([0, "14"])], [0, resources], [1, document])
	const engine = print(root, true)
	const after = [
		"%AI11_BeginTextDocument",
		"/AI11TextDocument : /ASCII85Decode ,",
		encode85(engine) + "~>",
		point(8191 - width / 2) +
			" " +
			point(8191 - height / 2) +
			" /RulerOrigin ,",
		";",
		"%AI11_EndTextDocument",
		"",
	].join("\r")
	return after
}
