// SPDX-License-Identifier: MPL-2.0
import { textString } from "../objects.ts"
import type { ArtworkItem } from "./artwork.ts"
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
const paint = (components: readonly number[]) =>
	fields(
		[99, "/SimplePaint"],
		[0, fields([0, "1"], [1, ["1.0", ...components.map(real)]])],
	)

function storyOf(frame: TextFrame) {
	if (frame.font !== "ArialMT")
		throw new TypeError("Editable Illustrator text requires ArialMT")
	if (frame.kind === "areaText" && frame.flow !== "reflow")
		throw new TypeError("Editable Illustrator area text requires reflow")
	const text = frame.kind === "areaText" ? frame.lines.join(" ") : frame.text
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
const identity = ["1.0", "0.0", "0.0", "1.0", "0.0", "0.0"]
// The text engine uses canvas coordinates with Y down. The editable path
// below is relative to the artboard's top left with Y up.
function geometry(frame: TextFrame, index: number, w: number, h: number) {
	const ox = 8191 - w / 2,
		oy = 8191 - h / 2
	const key = id("frame/" + index)
	if (frame.kind === "pointText")
		return fields(
			[97, key],
			[0, [real(ox + frame.at[0]), real(oy + h - frame.at[1])]],
			[2, fields([2, identity])],
		)
	const pts = corners(frame, h)
	const chain = pts
		.slice(1)
		.flatMap((end, i) => [pts[i]!, pts[i]!, end, end])
		.flatMap(([x, y]) => [real(ox + x), real(oy + y)])
	return fields(
		[97, key],
		[1, fields([0, chain])],
		[2, fields([0, "1"], [2, identity], [7, "18.0"], [8, "18.0"])],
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
					...corners(frame, height).map(
						([x, y], i) => point(x) + " " + point(-y) + (i ? " L" : " m"),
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

// One unthreaded frame per story. No glyph cache or explicit soft breaks.
// Illustrator composes the paragraph on open using the installed font.
function storyData(frame: TextFrame, index: number) {
	const story = storyOf(frame)
	const fill = paint(frame.fill.components)
	function run(style: Dict) {
		return fields([
			0,
			[fields([0, fields([0, style])], [1, String(story.length)])],
		])
	}
	const paragraph = fields(
		[97, id("paragraph-run/" + index)],
		[0, utf("")],
		[5, fields([0, "0"], [33, "0"], [35, "0"])],
		[6, "0"],
	)
	const character = fields(
		[97, id("character-run/" + index)],
		[0, utf("")],
		[5, "0"],
		[
			6,
			fields(
				[0, "0"],
				[1, real(frame.size)],
				[4, "false"],
				[5, real(leading(frame))],
				[53, fill],
				[92, "0.0"],
			),
		],
	)
	const content = fields(
		[0, utf(story)],
		[5, run(paragraph)],
		[6, run(character)],
		[10, fields([0, "4"], [2, "true"])],
	)
	const link = fields([4, version], [0, [ref(index)]])
	return fields([0, content], [1, link])
}
export function textDocument(
	frames: readonly TextFrame[],
	width: number,
	height: number,
) {
	const frame = frames[0]!
	const font = fields(
		[99, "/CoolTypeFont"],
		[97, id(frame.font)],
		[0, fields([0, utf(frame.font)], [2, "1"])],
	)
	const fill = paint(frame.fill.components)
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
	const normalPara = fields(
		[0, "0"],
		[1, "0.0"],
		[2, "0.0"],
		[3, "0.0"],
		[4, "0.0"],
		[5, "0.0"],
		[9, "false"],
		[33, "0"],
		[35, "0"],
	)
	const resources = fields(
		[1, resource(font)],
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
					[5, normalPara],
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
		[1, frames.map(storyData)],
		[2, normalChar],
		[3, normalPara],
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
