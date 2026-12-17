// SPDX-License-Identifier: MPL-2.0
import { readImage, type ImageSources } from "./images.ts"
import { installedFonts, installedName } from "./fonts.ts"
import { rgb, gray, cmyk, separation, spot } from "../color.ts"
import {
	pdfDictionaryEntries,
	pdfValueName,
	type PdfContentOperation,
} from "../inspect.ts"
import type {
	PdfDictionary,
	PdfIndirectValue,
	PdfStream,
	PdfValue,
} from "../objects.ts"
import { isKind } from "../parser/syntax.ts"
import { checkClip } from "../authoring.ts"
import type {
	ArtworkClip,
	ArtworkDocument,
	ArtworkItem,
	ArtworkPoint,
} from "./artwork.ts"
import { concat, point, PdfPath, type Matrix, type Box } from "./pdf-path.ts"
import { PdfText, type PdfArtworkOptions, type TextState } from "./pdf-text.ts"

type State = TextState & { clips?: readonly ArtworkClip[] }
type Value = PdfIndirectValue | undefined
export interface Context {
	images: ImageSources
	decode: (stream: PdfStream) => Uint8Array
	outputIntent?: ArtworkDocument["outputIntent"]
	board: ArtworkDocument["artboards"][number]
	artboard: number
	options: PdfArtworkOptions
	editing: boolean
	emit: (item: ArtworkItem, group?: PdfDictionary) => void
	resolve: (v: PdfValue | undefined) => Value
	field: (v: PdfDictionary | PdfStream | undefined, key: string) => Value
	operations: (streams: readonly Value[]) => readonly PdfContentOperation[]
}

function numeric(v: unknown) {
	if (typeof v !== "number" || !Number.isFinite(v))
		throw new TypeError("Expected a finite number")
	return v
}
function transform(values: readonly unknown[]): Matrix {
	if (values.length !== 6) throw new TypeError("Expected six matrix entries")
	return [
		numeric(values[0]),
		numeric(values[1]),
		numeric(values[2]),
		numeric(values[3]),
		numeric(values[4]),
		numeric(values[5]),
	]
}
function resource(
	ctx: Context,
	resources: PdfDictionary | undefined,
	category: string,
	alias: PdfValue | undefined,
) {
	const key = pdfValueName(alias)
	const table = ctx.field(resources, category)
	if (!key || !isKind(table, "dictionary"))
		throw new TypeError("Missing " + category + " resource")
	return ctx.field(table, key)
}
function fontName(ctx: Context, font: Value) {
	if (
		!isKind(font, "dictionary") ||
		!["Type1", "TrueType"].includes(
			pdfValueName(ctx.field(font, "Subtype")) ?? "",
		) ||
		pdfValueName(ctx.field(font, "Encoding")) !== "WinAnsiEncoding" ||
		ctx.field(font, "ToUnicode")
	)
		throw new TypeError(
			"Expected a simple WinAnsi font without a custom character map",
		)
	const name = pdfValueName(ctx.field(font, "BaseFont"))
	if (!name) throw new TypeError("Missing BaseFont")
	if (
		ctx.editing &&
		(!Object.hasOwn(installedFonts, name) ||
			pdfValueName(ctx.field(font, "Subtype")) !== "Type1" ||
			ctx.field(font, "Widths") ||
			ctx.field(font, "FontDescriptor"))
	)
		throw new TypeError(
			"Editable PDF text requires a standard WinAnsi face without custom metrics",
		)
	return mappedFont(name, ctx.options)
}
export function mappedFont(name: string, options: PdfArtworkOptions) {
	const fonts = options.fonts
	if (fonts && Object.hasOwn(fonts, name)) return fonts[name]!
	if (/^[A-Z]{6}\+/u.test(name))
		throw new TypeError("Map the subset font " + name + " to an installed face")
	return installedName(name)
}

function checkPaint(ctx: Context, resource: Value, state: State) {
	if (!isKind(resource, "dictionary"))
		throw new TypeError("Expected an ExtGState dictionary")
	const op = ctx.field(resource, "op"),
		OP = ctx.field(resource, "OP"),
		mode = ctx.field(resource, "OPM")
	for (const [key, entry] of pdfDictionaryEntries(resource)) {
		const v = ctx.resolve(entry)
		if (key === "Type" && pdfValueName(v) === "ExtGState") continue
		if ((key === "ca" || key === "CA") && v === 1) continue
		if ((key === "op" || key === "OP") && typeof v === "boolean") continue
		if (key === "OPM" && (v === 0 || v === 1)) continue
		if (key === "BM" && pdfValueName(v) === "Normal") continue
		if (key === "SMask" && pdfValueName(v) === "None") continue
		throw new TypeError("Unsupported graphics state /" + key)
	}
	state.paintState = {
		fillOverprint:
			op === true ||
			(op === undefined &&
				(OP === true ||
					(OP === undefined && !!state.paintState?.fillOverprint))),
		strokeOverprint:
			OP === true || (OP === undefined && !!state.paintState?.strokeOverprint),
		overprintMode:
			mode === 1 ? 1 : mode === 0 ? 0 : (state.paintState?.overprintMode ?? 0),
	}
}

function spotSpace(ctx: Context, space: Value) {
	if (
		!isKind(space, "array") ||
		space.items.length !== 4 ||
		pdfValueName(ctx.resolve(space.items[0])) !== "Separation"
	)
		throw new TypeError("Unsupported color space or spot ink")
	const name = pdfValueName(ctx.resolve(space.items[1])),
		alternate = pdfValueName(ctx.resolve(space.items[2])),
		fn = ctx.resolve(space.items[3])
	if (
		!name ||
		(alternate !== "DeviceCMYK" && alternate !== "DeviceRGB") ||
		!isKind(fn, "dictionary") ||
		ctx.field(fn, "FunctionType") !== 2
	)
		throw new TypeError("Unsupported spot ink alternate")
	const count = alternate === "DeviceRGB" ? 3 : 4
	function values(key: string, length: number) {
		const v = ctx.field(fn as PdfDictionary, key)
		if (!isKind(v, "array") || v.items.length !== length)
			throw new TypeError("Invalid tint transform " + key)
		return v.items.map((n) => numeric(ctx.resolve(n)))
	}
	if (
		values("Domain", 2).join() !== "0,1" ||
		(ctx.field(fn, "Range") &&
			values("Range", count * 2).some((v, i) => v !== i % 2))
	)
		throw new TypeError("Unsupported tint transform domain or range")
	function endpoint(key: string) {
		const v = values(key, count)
		if (count === 3) return rgb(v[0]!, v[1]!, v[2]!)
		return cmyk(v[0]!, v[1]!, v[2]!, v[3]!)
	}
	return spot(
		separation(name, {
			type: "exponential",
			zero: endpoint("C0"),
			full: endpoint("C1"),
			exponent: numeric(ctx.field(fn, "N")),
		}),
		1,
	)
}

// Form XObjects have an implicit clip, even when there is no W operator.
// Flatten only when the transformed hull (including stroke) is inside it.
function drawForm(
	ctx: Context,
	form: Value,
	resources: PdfDictionary | undefined,
	state: State,
	group: PdfDictionary | undefined,
	depth: number,
) {
	if (
		isKind(form, "stream") &&
		pdfValueName(ctx.field(form, "Subtype")) === "Image"
	) {
		if (state.paintState?.fillOverprint)
			throw new TypeError("Unsupported image overprint")
		ctx.emit(
			{
				kind: "image",
				matrix: state.matrix,
				source: ctx.images.get(form, () => readImage(ctx, form)),
			},
			group,
		)
		return
	}
	if (
		!isKind(form, "stream") ||
		pdfValueName(ctx.field(form, "Subtype")) !== "Form"
	)
		throw new TypeError("Unsupported XObject")
	if (depth >= 32) throw new RangeError("Form nesting limit exceeded")
	if (
		ctx.field(form, "Group") ||
		ctx.field(form, "OC") ||
		ctx.field(form, "Ref")
	)
		throw new TypeError("Unsupported Form group, membership or reference")
	const local = ctx.field(form, "Resources") ?? resources
	if (local !== undefined && !isKind(local, "dictionary"))
		throw new TypeError("Invalid Form resources")
	const m = ctx.field(form, "Matrix")
	if (m !== undefined && !isKind(m, "array"))
		throw new TypeError("Invalid Form matrix")
	const matrix = m
		? concat(state.matrix, transform(m.items.map(ctx.resolve)))
		: state.matrix
	const box = ctx.field(form, "BBox")
	if (!isKind(box, "array") || box.items.length !== 4)
		throw new TypeError("Expected a Form BBox")
	const n = (i: number) => numeric(ctx.resolve(box.items[i]))
	const check = formClip(ctx.board, matrix, [n(0), n(1), n(2), n(3)])
	function emit(item: ArtworkItem, layer?: PdfDictionary) {
		ctx.emit(check(item), layer)
	}
	drawContent(
		{ ...ctx, emit },
		ctx.operations([form]),
		local,
		matrix,
		{ ...state, clips: [] },
		group,
		depth + 1,
	)
}

export function formClip(
	board: Context["board"],
	matrix: Matrix,
	[x, y, right, top]: Box,
) {
	const boundary = new PdfPath()
	boundary.rect(matrix, x, y, right - x, top - y)
	if (right <= x || top <= y)
		throw new TypeError("Invalid Form clipping rectangle")
	const clip = concat(matrix, [right - x, 0, 0, top - y, x, y])
	function insideForm(item: ArtworkItem): boolean {
		if (!boundary.rectangle) return false
		const [l, b, r, t] = boundary.rectangle
		if (l <= 0 && b <= 0 && r >= board.width && t >= board.height) return true
		if (item.kind === "group") return item.items.every(insideForm)
		if (item.kind !== "path" && item.kind !== "rectangle") return false
		const margin =
			(item.stroke?.width ?? 0) * (item.kind === "rectangle" ? 0.5 : 5)
		const inside = ([x, y]: ArtworkPoint) =>
			x >= l + margin && x <= r - margin && y >= b + margin && y <= t - margin
		const safe =
			item.kind === "rectangle"
				? inside(item.at) &&
					inside([item.at[0] + item.width, item.at[1] + item.height])
				: [item, ...(item.subpaths ?? [])].every((c) =>
						c.points.every(
							(p) =>
								inside(p.at) &&
								(!p.incoming || inside(p.incoming)) &&
								(!p.outgoing || inside(p.outgoing)),
						),
					)
		return safe
	}
	return (item: ArtworkItem): ArtworkItem =>
		insideForm(item) ? item : { kind: "group", clip, items: [item] }
}
const arities: Record<string, number> = {
	q: 0,
	Q: 0,
	cm: 6,
	m: 2,
	l: 2,
	c: 6,
	v: 4,
	y: 4,
	h: 0,
	re: 4,
	W: 0,
	"W*": 0,
	n: 0,
	S: 0,
	s: 0,
	f: 0,
	F: 0,
	B: 0,
	b: 0,
	"f*": 0,
	"B*": 0,
	"b*": 0,
	w: 1,
	J: 1,
	j: 1,
	M: 1,
	d: 2,
	k: 4,
	K: 4,
	cs: 1,
	CS: 1,
	scn: 1,
	SCN: 1,
	rg: 3,
	RG: 3,
	g: 1,
	G: 1,
	gs: 1,
	Do: 1,
	BDC: 2,
	BMC: 1,
	EMC: 0,
	BT: 0,
	ET: 0,
	Tf: 2,
	TL: 1,
	Tm: 6,
	Td: 2,
	TD: 2,
	"T*": 0,
	Tj: 1,
	TJ: 1,
	"'": 1,
	Tc: 1,
	Tw: 1,
	Ts: 1,
	Tz: 1,
	Tr: 1,
}

export function initialState(matrix: Matrix): State {
	return {
		matrix,
		fill: gray(0),
		stroke: gray(0),
		width: 1,
		cap: "butt",
		join: 0,
		miter: 10,
		dashed: false,
		size: 0,
		leading: 0,
	}
}
export function drawContent(
	ctx: Context,
	ops: readonly PdfContentOperation[],
	resources: PdfDictionary | undefined,
	matrix: Matrix,
	inherited?: State,
	group?: PdfDictionary,
	depth = 0,
) {
	if (ctx.editing) {
		const spaces = ctx.field(resources, "ColorSpace")
		if (
			isKind(spaces, "dictionary") &&
			["DefaultGray", "DefaultRGB", "DefaultCMYK"].some((key) =>
				ctx.field(spaces, key),
			)
		)
			throw new TypeError("Unsupported default color space override")
	}
	const stack: State[] = []
	const marked: (PdfDictionary | undefined)[] = []
	let state: State = inherited ? { ...inherited, matrix } : initialState(matrix)
	let path = new PdfPath()
	let text: PdfText | undefined
	let clip = false
	// A single clipping operation may enclose many painted objects. Buffer
	// the shared prefix until all children are known (including Form bounds).
	const pending: { clip: ArtworkClip; items: ArtworkItem[] }[] = []
	let clipLayer: PdfDictionary | undefined
	function flush(keep: number) {
		while (pending.length > keep) {
			const mask = pending.pop()!
			const group: ArtworkItem = { kind: "group", ...mask }
			if (pending.length) pending.at(-1)!.items.push(group)
			else ctx.emit(group, clipLayer)
		}
	}
	function emit(item: ArtworkItem, layer?: PdfDictionary) {
		const clips = state.clips ?? []
		let keep = 0
		if (layer === clipLayer)
			while (keep < pending.length && pending[keep]!.clip === clips[keep])
				keep++
		flush(keep)
		clipLayer = layer
		for (let i = keep; i < clips.length; i++)
			pending.push({ clip: clips[i]!, items: [] })
		if (pending.length) pending.at(-1)!.items.push(item)
		else ctx.emit(item, layer)
	}
	function active() {
		if (!text) throw new TypeError("Expected BT")
		return text
	}
	function show(v: PdfValue | undefined) {
		if (!isKind(v, "literal-string") && !isKind(v, "hex-string"))
			throw new TypeError("Expected a PDF text string")
		active().show(v.bytes, state)
	}
	for (const { operator: op, operands: args, offset } of ops) {
		try {
			if (Object.hasOwn(arities, op) && args.length !== arities[op])
				throw new TypeError("Wrong operand count")
			const n = (i: number) => numeric(args[i])
			const at = (i: number) => point(state.matrix, n(i), n(i + 1))
			if (clip && op !== "n") throw new TypeError("Unsupported clipping path")
			switch (op) {
				case "q":
					stack.push({ ...state })
					break
				case "Q": {
					const saved = stack.pop()
					if (!saved) throw new TypeError("Unmatched Q")
					state = saved
					break
				}
				case "cm":
					state.matrix = concat(state.matrix, transform(args))
					break
				case "m":
					path.move(at(0))
					break
				case "l":
					path.line(at(0))
					break
				case "c":
					path.line(at(4), at(0), at(2))
					break
				case "v":
					path.line(at(2), path.points.at(-1)?.at, at(0))
					break
				case "y":
					path.line(at(2), at(0), at(2))
					break
				case "h":
					path.close()
					break
				case "re":
					path.rect(state.matrix, n(0), n(1), n(2), n(3))
					break
				case "W":
				case "W*": {
					const box = path.rectangle
					let boundary: ArtworkClip | undefined
					if (box) {
						const [x, y, right, top] = box
						if (
							x > 0 ||
							y > 0 ||
							right < ctx.board.width ||
							top < ctx.board.height
						)
							boundary = [right - x, 0, 0, top - y, x, y]
					} else {
						boundary = path.geometry(op === "W*")
						checkClip(boundary)
					}
					if (boundary) {
						if ((state.clips?.length ?? 0) >= 32)
							throw new RangeError("Too many nested clipping paths")
						state.clips = [...(state.clips ?? []), boundary]
					}
					clip = true
					break
				}
				case "n":
					path = new PdfPath()
					clip = false
					break
				case "S":
				case "s":
				case "f":
				case "F":
				case "B":
				case "b":
				case "b*":
				case "B*":
				case "f*":
					if (op === "s" || op === "b" || op === "b*") path.close()
					emit(
						path.paint(
							state,
							!["s", "S"].includes(op),
							!["f", "F", "f*"].includes(op),
							op.endsWith("*"),
						),
						group,
					)
					path = new PdfPath()
					break
				case "w":
					state.width = n(0)
					break
				case "J": {
					const cap = (["butt", "round", "square"] as const)[n(0)]
					if (!cap) throw new TypeError("Invalid line cap")
					state.cap = cap
					break
				}
				case "j":
					state.join = n(0)
					break
				case "M":
					state.miter = n(0)
					break
				case "d":
					if (!isKind(args[0], "array"))
						throw new TypeError("Expected a dash array")
					state.dashed = args[0].items.length > 0
					break
				case "rg":
				case "RG":
					state[op === "rg" ? "fill" : "stroke"] = rgb(n(0), n(1), n(2))
					break
				case "g":
				case "G":
					state[op === "g" ? "fill" : "stroke"] = gray(n(0))
					break
				case "gs":
					checkPaint(ctx, resource(ctx, resources, "ExtGState", args[0]), state)
					break
				case "k":
				case "K":
					state[op === "k" ? "fill" : "stroke"] = cmyk(n(0), n(1), n(2), n(3))
					break
				case "cs":
				case "CS": {
					if (!ctx.field(resources, "ColorSpace"))
						throw new TypeError("Unsupported color space or spot ink")
					state[op === "cs" ? "fill" : "stroke"] = spotSpace(
						ctx,
						resource(ctx, resources, "ColorSpace", args[0]),
					)
					break
				}
				case "scn":
				case "SCN": {
					const key = op === "scn" ? "fill" : "stroke"
					const current = state[key]
					if (current.space !== "Separation")
						throw new TypeError("Expected a spot ink")
					state[key] = spot(current.ink, n(0))
					break
				}
				case "Do":
					drawForm(
						{ ...ctx, emit },
						resource(ctx, resources, "XObject", args[0]),
						resources,
						state,
						group,
						depth,
					)
					break
				case "BDC":
				case "BMC": {
					marked.push(group)
					if (pdfValueName(args[0]) === "OC") {
						const layer = resource(ctx, resources, "Properties", args[1])
						if (
							text ||
							!isKind(layer, "dictionary") ||
							pdfValueName(ctx.field(layer, "Type")) !== "OCG" ||
							(group && group !== layer)
						)
							throw new TypeError("Unsupported optional content membership")
						group = layer
					}
					break
				}
				case "EMC":
					if (!marked.length || (text && group !== marked.at(-1)))
						throw new TypeError("Invalid marked content boundary")
					group = marked.pop()
					break
				case "BT":
					if (text) throw new TypeError("Nested BT")
					text = new PdfText(ctx.editing)
					break
				case "ET":
					active().finish(ctx.board, ctx.artboard, ctx.options, (item) =>
						emit(item, group),
					)
					text = undefined
					break
				case "Tf":
					state.font = fontName(ctx, resource(ctx, resources, "Font", args[0]))
					state.size = n(1)
					break
				case "TL":
					state.leading = n(0)
					break
				case "Tm":
					active().position(transform(args))
					break
				case "Td":
				case "TD":
					if (op === "TD") state.leading = -n(1)
					active().move(n(0), n(1), op === "TD")
					break
				case "T*":
				case "'":
					active().move(0, -state.leading, true)
					if (op === "'") show(args[0])
					break
				case "Tj":
					show(args[0])
					break
				case "TJ":
					if (!isKind(args[0], "array"))
						throw new TypeError("Expected a TJ array")
					for (const v of args[0].items) {
						if (v === 0) continue
						if (typeof v === "number")
							throw new TypeError(
								"Positioned glyphs cannot be merged into a text run",
							)
						show(v)
					}
					break
				case "Tc":
				case "Tw":
				case "Ts":
				case "Tr":
				case "Tz":
					if (op === "Tr") {
						if (![0, 1, 2, 3].includes(n(0)))
							throw new TypeError("Unsupported text rendering mode")
						state.renderingMode = n(0) as 0 | 1 | 2 | 3
					} else
						state[
							(
								{
									Tc: "characterSpacing",
									Tw: "wordSpacing",
									Ts: "rise",
									Tz: "horizontalScale",
								} as const
							)[op]
						] = n(0)
					break
				default:
					throw new TypeError("Unsupported PDF operator")
			}
		} catch (error) {
			throw new TypeError(
				`Page ${ctx.artboard + 1}, ${op} at decoded offset ${offset}: ${error instanceof Error ? error.message : String(error)}`,
				{ cause: error },
			)
		}
	}
	if (text || stack.length || marked.length || clip || path.points.length)
		throw new TypeError("Unfinished content on page " + (ctx.artboard + 1))
	flush(0)
}
