// SPDX-License-Identifier: MPL-2.0
import type { FontBindings } from "./fonts.ts"
import { parseJpeg } from "../content.ts"
import { ascii } from "../objects.ts"
import { iccColorSpace, assertCmykProfile, sameBytes } from "../icc.ts"
import { mapGeometry } from "../authoring.ts"
import { isClipMatrix } from "./artwork.ts"
import { point } from "./pdf-path.ts"
import { raster } from "./images.ts"
import type { PdfColor } from "../color.ts"
import type {
	ArtworkDocument,
	ArtworkItem,
	ArtworkAnchor,
	ArtworkPoint,
} from "./artwork.ts"
import { formatPdfNumber as num } from "../syntax.ts"
import { encode85, lines, uuid } from "./native-format.ts"
import {
	textFonts,
	textFrame,
	textDocument,
	type TextFrame,
} from "./native-text.ts"
function literal(label: string) {
	if (!/^[ -~]+$/u.test(label))
		throw new TypeError("Illustrator artboard names require printable ASCII")
	return "(" + label.replace(/[()\\]/gu, "\\$&") + ")"
}
function layerLiteral(name: string) {
	// Ln contains UTF-8 bytes in a PostScript string. Keep the record ASCII.
	return (
		"(" +
		Array.from(new TextEncoder().encode(name), (b) =>
			b >= 32 && b <= 126 && ![40, 41, 92].includes(b)
				? String.fromCharCode(b)
				: "\\" + b.toString(8).padStart(3, "0"),
		).join("") +
		")"
	)
}
function pathGeometry(
	points: readonly ArtworkAnchor[],
	closed: boolean,
	h: number,
) {
	const xy = ([x, y]: ArtworkPoint) => num(x) + " " + num(y - h)
	const ops = [xy(points[0]!.at) + " m"]
	for (let i = 1; i < points.length + (closed ? 1 : 0); i++) {
		const prev = points[i - 1]!,
			next = points[i % points.length]!
		ops.push(
			prev.outgoing || next.incoming
				? [
						xy(prev.outgoing ?? prev.at),
						xy(next.incoming ?? next.at),
						xy(next.at),
						"C",
					].join(" ")
				: xy(next.at) + " L",
		)
	}
	return ops
}
const appearance = ["0 1 0 0 0 Xy", "0 J 0 j 1 w 10 M []0 d", "0 XR"]
// AI10_ArtUID is an XML ID, not a display string. A raw space triggers
// Illustrator's recovery dialog. A numbered suffix disambiguates duplicates.
function identifiers() {
	const next = new Map<string, number>()
	return (label: string) => {
		if (/[^\x20-\uD7FF\uE000-\uFFFD]/u.test(label))
			throw new TypeError(
				"Unsupported Illustrator layer or item name: " + label,
			)
		const base = label.replace(/[^a-zA-Z]|^./gu, (c, i: number) => {
			if ((i && /[0-9.:-]/u.test(c)) || /[a-zA-Z]/u.test(c)) return c
			if (
				c === " " &&
				i < label.length - 1 &&
				!/^x(?:[\da-f]{2}|[\da-f]{4})(?:[^a-z\d.:-]|$)/iu.test(
					label.slice(i + 1),
				)
			)
				return "_"
			return (
				"_x" +
				c
					.charCodeAt(0)
					.toString(16)
					.toUpperCase()
					.padStart(c.charCodeAt(0) > 255 ? 4 : 2, "0") +
				"_"
			)
		})
		const n = next.get(base) ?? 0
		next.set(base, n + 1)
		const id = n ? base + "_" + String(n).padStart(20, "0") + "_" : base
		return "%_/XMLUID : (" + id + ") ; (AI10_ArtUID) ,"
	}
}
function identity(uid: string) {
	return ["%_/ArtDictionary :", uid, "%_;", "%_"]
}
function rgbOperands(rgb: readonly [number, number, number]) {
	// Legacy readers use the first four operands. The final three are RGB.
	const v = Math.max(...rgb)
	const alt = rgb.map((x) => (v === 0 ? 0 : 1 - x / v))
	return [...alt, 1 - v, ...rgb].map(num)
}
function paint(color: PdfColor, stroke = false) {
	if (color.space === "Separation") {
		const { full, zero, exponent, sourceProfile } = color.ink.tintTransform
		if (
			full.space === "DeviceGray" ||
			sourceProfile ||
			exponent !== 1 ||
			zero.components.some((v) => v !== (full.space === "DeviceRGB" ? 1 : 0))
		)
			throw new TypeError(
				"Editable spot ink requires a linear paper-to-process tint transform",
			)
		// Illustrator's x/X operand is the fraction of paper, opposite to PDF tint.
		return [
			...(full.space === "DeviceRGB"
				? rgbOperands(full.components)
				: full.components.map(num)),
			literal(color.ink.name),
			num(1 - color.tint),
			full.space === "DeviceRGB"
				? stroke
					? "1 XX"
					: "1 Xx"
				: stroke
					? "X"
					: "x",
		].join(" ")
	}
	if (color.space === "DeviceGray")
		return num(color.components[0]) + (stroke ? " G" : " g")
	if (color.space === "DeviceCMYK")
		return color.components.map(num).join(" ") + (stroke ? " K" : " k")
	return rgbOperands(color.components).join(" ") + (stroke ? " XA" : " Xa")
}
function shape(
	item: Extract<ArtworkItem, { kind: "rectangle" | "path" }>,
	h: number,
	uid: string,
) {
	let pts: readonly ArtworkAnchor[], closed: boolean
	if (item.kind === "rectangle") {
		const [x, y] = item.at,
			u = x + item.width,
			v = y + item.height
		pts = [{ at: [u, y] }, { at: [x, y] }, { at: [x, v] }, { at: [u, v] }]
		closed = true
	} else {
		pts = item.points
		closed = item.closed
	}
	const fill = item.fill,
		stroke = item.stroke
	const state = item.paintState
	if (
		state &&
		(state.fillOverprint || state.strokeOverprint) &&
		state.overprintMode !== 1
	)
		throw new TypeError("Only overprint mode 1 is representable")
	if (
		(state?.fillOverprint &&
			fill &&
			fill.space !== "DeviceCMYK" &&
			fill.space !== "Separation") ||
		(state?.strokeOverprint &&
			stroke &&
			stroke.color.space !== "DeviceCMYK" &&
			stroke.color.space !== "Separation")
	)
		throw new TypeError("Overprint requires CMYK or spot paint")
	const cap = { butt: 0, round: 1, square: 2 }[stroke?.cap ?? "butt"]
	const op = fill ? (stroke ? "b" : "f") : "s"
	const contours = [
		{ points: pts, closed },
		...(item.kind === "path" ? (item.subpaths ?? []) : []),
	]
	const compound = contours.length > 1
	// Inside *u ... *U each contour carries its paint. Ending the first
	// contour with n/N left the compound unpainted in Illustrator 31 (M85).
	const geometry = contours
		.flatMap((contour) => [
			...pathGeometry(contour.points, contour.closed, h),
			contour.closed ? op : op.toUpperCase(),
		])
		.join("\r")
	return lines(
		"0 Ae",
		"1 Ap",
		pts.length + " As",
		...(fill ? [state?.fillOverprint ? "1 O" : "0 O", paint(fill)] : []),
		...(stroke
			? [state?.strokeOverprint ? "1 R" : "0 R", paint(stroke.color, true)]
			: []),
		appearance[0]!,
		cap + " J 0 j " + num(stroke?.width ?? 1) + " w 10 M []0 d",
		item.kind === "path" && item.fillRule === "evenodd" ? "1 XR" : "0 XR",
		compound ? "*u\r" + geometry + "\r*U" : geometry,
		...identity(uid),
	)
}
// Place artboards on one canvas in page-tree order. Local (0,0) is
// bottom left. Art coordinates use the top left of the layout as (0,0).
function layout(art: ArtworkDocument) {
	let x = 0,
		y = 0,
		width = 0,
		height = 0
	const boards = art.artboards.map((board) => {
		if (x + board.width > 16382) {
			x = 0
			y = height + 36
		}
		const box = { ...board, x, y }
		width = Math.max(width, x + board.width)
		height = Math.max(height, y + board.height)
		x += board.width + 36
		return box
	})
	if (width > 16382 || height > 16382)
		throw new RangeError("Artboards exceed the Illustrator canvas")
	return { boards, width, height }
}
type Layout = ReturnType<typeof layout>
function layers(
	art: ArtworkDocument,
	frames: TextFrame[],
	canvas: Layout,
	binary: Uint8Array[],
) {
	const identifier = identifiers()
	const h = canvas.height
	const colors = ["79 128 255", "255 79 79", "79 180 80", "190 100 220"]
	function draw(
		it: ArtworkItem,
		serial: string,
		board: Layout["boards"][number],
	): string {
		const shift = ([x, y]: ArtworkPoint): ArtworkPoint => [
			x + board.x,
			y + (h - board.height - board.y),
		]
		const uid = identifier(it.name ?? "Item " + serial)
		if (it.kind === "image")
			return (
				raster(it, [board.x, -board.y - board.height], binary) +
				lines(...identity(uid))
			)
		if (it.kind === "group") {
			const children = it.items
				.map((child, i) => draw(child, serial + " " + (i + 1), board))
				.join("")
			if (it.clip) {
				// Illustrator consumes the mask last in a q/Q group. W marks
				// the closed, unpainted path, independently of the child paint.
				const clip = it.clip
				const boundary = isClipMatrix(clip)
					? {
							closed: true,
							points: [
								[0, 0],
								[1, 0],
								[1, 1],
								[0, 1],
							].map(([x, y]) => ({ at: shift(point(clip, x!, y!)) })),
							subpaths: [],
							fillRule: "nonzero",
						}
					: mapGeometry(clip, shift)
				const parts = [boundary, ...(boundary.subpaths ?? [])]
				const mask = parts.flatMap((part) => [
					...pathGeometry(part.points, true, h),
					"h",
					"W",
					"n",
				])
				return (
					lines("q") +
					children +
					lines(
						"0 Ae",
						"1 Ap",
						boundary.points.length + " As",
						appearance[0]!,
						appearance[1]!,
						boundary.fillRule === "evenodd" ? "1 XR" : "0 XR",
						...(parts.length > 1 ? ["*u", ...mask, "*U"] : mask),
						"Q",
						...identity(uid),
						"9 () XW",
					)
				)
			}
			return lines("u") + children + lines("U", ...identity(uid), "9 () XW")
		}
		if (it.kind === "areaText" || it.kind === "pointText") {
			const index = frames.length
			const frame = { ...it, at: shift(it.at) }
			frames.push(frame)
			return textFrame(frame, index, h, uid)
		}
		if (art.artboards.length === 1) return shape(it, h, uid)
		return shape(
			it.kind === "rectangle"
				? { ...it, at: shift(it.at) }
				: {
						...it,
						...mapGeometry(it, shift),
					},
			h,
			uid,
		)
	}
	return art.layers
		.map((layer, i) => {
			const uid = identifier(layer.name)
			const body = layer.items
				.map((it, j) =>
					draw(it, i + 1 + " " + (j + 1), canvas.boards[it.artboard ?? 0]!),
				)
				.join("")
			return (
				lines(
					"%AI5_BeginLayer",
					Number(layer.visible !== false) +
						" 1 " +
						Number(!layer.locked) +
						" 1 0 0 1 " +
						Number(i === art.layers.length - 1) +
						" " +
						colors[i % colors.length] +
						" 0 50 0 Lb",
					layerLiteral(layer.name) + " Ln",
					body ? "1 AE" : "0 AE",
					...identity(uid),
					"0 A",
					"0 Xw",
				) +
				body +
				lines("LB", "%AI5_EndLayer--")
			)
		})
		.join("")
}
// Illustrator stores the artboard array in the Recorded dictionary. LastArtboardID
// belongs to a second, non-recorded dictionary.
function boardData(canvas: Layout, documentProfile?: Uint8Array) {
	return lines(
		"%AI9_BeginDocumentData",
		"%_/Document :",
		"%_/Dictionary :",
		"%_(14.0.0) /String (kAIFullDocumentVersionStr) ,",
		"%_16383 /Int (AIDocumentCanvasSize) ,",
		"%_1 /Bool (AI11 Preserve Text Editability) ,",
		"%_/Array :",
		...canvas.boards.flatMap(({ name, width: w, height: h, x, y }, i) => [
			"%_/Dictionary :",
			"%_/FillStyle : " + appearance[0],
			"%_" + appearance[1],
			"%_0 XR",
			"%_0 0 Xd",
			"%_/Def ; ",
			"%_ (EachArtboardColor) ,",
			"%_" + Number(i === 0) + " /Bool (IsArtboardSelected) ,",
			"%_0 /Bool (IsArtboardLocked) ,",
			"%_0 /Bool (IsArtboardDefaultName) ,",
			"%_1 /Real (PAR) ,",
			"%_" + num(x + w) + " -" + num(y + h) + " /RealPointRelToROrigin",
			"%_ (PositionPoint2) ,",
			"%_" + num(x) + " " + num(-y) + " /RealPointRelToROrigin",
			"%_ (PositionPoint1) ,",
			"%_(" +
				uuid(JSON.stringify(i ? [name, w, h, i] : [name, w, h])) +
				") /String (ArtboardUUID) ,",
			"%_" +
				num(8191 - canvas.width / 2 + x) +
				" " +
				num(8191 - canvas.height / 2 + y) +
				" /RealPoint",
			"%_ (RulerOrigin) ,",
			"%_0 /Int (DisplayMark) ,",
			"%_" + literal(name) + " /UnicodeString (Name) ,",
			"%_; ,",
		]),
		"%_; (ArtboardArray) ,",
		"%_0 /Int (CropAreaActive) ,",
		"%_; /Recorded ,",
		"%_/Dictionary : /NotRecorded ,",
		...(documentProfile
			? [
					"%_" +
						documentProfile.length +
						" /Int (AI12 Document Profile Size) ,",
					"%_/Binary : /ASCII85Decode ,",
					"\0~>",
					"%_; (AI12 Document Profile Data) ,",
				]
			: []),
		"%_" + canvas.boards.length + " /Int (LastArtboardID) ,",
		"%_; /NotRecorded ,",
		"%_;",
		"%AI9_EndDocumentData",
	)
}
// Illustrator assigns one document process model. Do not silently convert
// the process numbers of mixed RGB/CMYK artwork without a color policy.
function colorModel(art: ArtworkDocument, documentProfile?: Uint8Array) {
	let rgb = !!art.blendingSpace && art.blendingSpace !== "DeviceCMYK",
		cmyk = art.blendingSpace === "DeviceCMYK" || !!art.outputIntent
	let profile =
		art.blendingSpace && art.blendingSpace !== "DeviceCMYK"
			? art.blendingSpace.rgbProfile
			: undefined
	let sampleBytes = 0
	let cmykSpot = false
	const inks = new Map<string, string>()
	function use(c: PdfColor | undefined) {
		if (c?.space === "DeviceRGB") rgb = true
		if (c?.space === "DeviceCMYK") cmyk = true
		if (c?.space === "Separation") {
			const { name, tintTransform } = c.ink
			if (tintTransform.full.space === "DeviceCMYK") cmykSpot = true
			const signature = JSON.stringify(tintTransform.full)
			if (inks.has(name) && inks.get(name) !== signature)
				throw new TypeError("Conflicting spot ink " + name)
			inks.set(name, signature)
		}
	}
	function visit(i: ArtworkItem) {
		if (i.kind === "group") return i.items.forEach(visit)
		if (i.kind === "image") {
			const src = i.source
			const jpeg = src instanceof Uint8Array ? parseJpeg(src) : undefined
			sampleBytes +=
				src instanceof Uint8Array
					? jpeg!.width *
						jpeg!.height *
						(jpeg!.colorSpace === "DeviceGray" ? 1 : 3)
					: src.data.length + (src.alpha?.length ?? 0)
			if (sampleBytes > 256 * 1024 * 1024)
				throw new RangeError("Native image samples exceed 256 MiB")
			if (src instanceof Uint8Array) {
				if (jpeg!.colorSpace === "DeviceRGB") rgb = true
				return
			}
			if ("sourceProfile" in src) {
				if (
					src.renderingIntent ||
					(profile && !sameBytes(profile, src.sourceProfile))
				)
					throw new TypeError(
						"Unsupported image intent or conflicting RGB profiles",
					)
				profile = src.sourceProfile
				rgb = true
			} else cmyk = true
			return
		}
		if (i.kind === "pointText" || i.kind === "areaText") {
			for (const style of i.runs ?? [i]) {
				if (!style.renderingMode || style.renderingMode === 2) use(style.fill)
				use(style.strokeColor)
			}
		} else {
			use(i.fill)
			use(i.stroke?.color)
		}
	}
	for (const layer of art.layers) layer.items.forEach(visit)
	if (rgb && cmyk)
		throw new TypeError("Mixed RGB and CMYK process colors require conversion")
	if (documentProfile !== undefined) {
		const space = iccColorSpace(documentProfile)
		if (
			space === "GRAY" ||
			(rgb && space !== "RGB ") ||
			(cmyk && space !== "CMYK")
		)
			throw new TypeError(
				"Illustrator document profile must match the RGB or CMYK process model",
			)
		if (space === "CMYK") assertCmykProfile(documentProfile)
		const existing = art.outputIntent?.profile ?? profile
		if (existing && !sameBytes(existing, documentProfile))
			throw new TypeError(
				"Illustrator document profile conflicts with the output intent or tagged RGB data",
			)
		return space === "CMYK" ? 2 : 1
	}
	return cmyk || (!rgb && cmykSpot) ? 2 : 1
}
// The 31.0.1 fitted views for 612 × 672 and 1188 × 840 both imply a
// 1746 × 1264 drawing area inside a 2536 × 1372 reference window.
// Save a deterministic view of the whole layout, including gaps between
// artboards. These are screen coordinates, independent of page geometry.
function openingView({ width, height }: Layout) {
	const viewportWidth = 1746,
		viewportHeight = 1264
	const inset = 10
	const fit = Math.min(
		(viewportWidth - 2 * inset) / width,
		(viewportHeight - 2 * inset) / height,
	)
	const zoom = Math.floor(Math.min(fit, 16) * 100) / 100
	// The origin is the upper left of the view in Y-up artwork points.
	const x = (width - viewportWidth / zoom) / 2
	const y = (viewportHeight / zoom - height) / 2
	const view = [x, y, zoom].map((v) => num(Number(v.toFixed(5)))).join(" ")
	const window = "2536 1372 26 0 0 12 56 0 0 0 1 1 0 1 1 0 1"
	// The modern record really is spelled OpenToVie. Leave visibility
	// and locking to each layer's Lb record, without a view override.
	return [
		"%AI17_Begin_Content_if_version_gt:24 4",
		"%AI10_OpenToVie: " + view + " 0 0 0 " + window,
		"%AI17_Alternate_Content",
		"%AI9_OpenToView: " + view + " " + window,
		"%AI17_End_Versioned_Content",
	]
}
export function nativeArtwork(
	art: ArtworkDocument,
	modified: Date,
	bindings?: FontBindings,
	documentProfile?: Uint8Array,
) {
	const model = colorModel(art, documentProfile)
	const canvas = layout(art)
	const frames: TextFrame[] = []
	// Profile data precedes the image sample planes in the native stream.
	const binary: Uint8Array[] = documentProfile
		? [encode85(documentProfile)]
		: []
	const body = layers(art, frames, canvas, binary)
	const date = modified.toISOString()
	const created =
		date.slice(5, 7) +
		"/" +
		date.slice(8, 10) +
		"/" +
		date.slice(2, 4) +
		" " +
		date.slice(11, 16)
	const { name } = art.artboards[0]!
	const { width: w, height: h } = canvas
	const header = [
		"%!PS-Adobe-3.0 ",
		// Illustrator uses the format label to interpret canvas coordinates.
		// With only "Mondrian", 31.0.1 shifted both ruler axes by 3871.5 pt.
		"%%Creator: Mondrian (Adobe Illustrator(R) 24.0 compatible)",
		"%%AI8_CreatorVersion: 31.0.1",
		"%%For: () ()",
		"%%Title: " + literal(name),
		"%%CreationDate: " + created,
		"%%Canvassize: 16383",
		"%%BoundingBox: 0 -" + h + " " + w + " 0",
		"%%HiResBoundingBox: 0 -" + h + " " + w + " 0",
		"%%DocumentProcessColors: Cyan Magenta Yellow Black",
		"%AI5_FileFormat 14.0",
		"%AI12_BuildNumber: 8",
		"%AI3_ColorUsage: Color",
		"%AI7_ImageSettings: 0",
		"%%RGBProcessColor: 0 0 0 ([Registration])",
		"%AI3_Cropmarks: 0 -" + h + " " + w + " 0",
		"%AI3_TemplateBox: " +
			[w / 2 + 0.5, -h / 2 - 0.5, w / 2 + 0.5, -h / 2 - 0.5].join(" "),
		"%AI3_TileBox: " +
			[w / 2 - 288, -h / 2 - 356, w / 2 + 288, 378 - h / 2].join(" "),
		"%AI3_DocumentPreview: None",
		"%AI5_ArtSize: 14400 14400",
		"%AI5_RulerUnits: 2",
		"%AI24_LargeCanvasScale: 1",
		"%AI9_ColorModel: " + model,
		"%AI5_ArtFlags: 0 0 0 1 0 0 1 0 0",
		"%AI5_TargetResolution: 800",
		"%AI5_NumLayers: " + art.layers.length,
		...openingView(canvas),
		"%%PageOrigin:" + [w / 2 - 400, -h / 2 - 300].join(" "),
		"%AI9_Flatten: 1",
		"%AI12_CMSettings: 00.MS",
		"%%EndComments",
	]
	const meta = lines(...header)
	const fonts = textFonts(frames, bindings)
	const fontList = fonts.names.join(" ")
	if (fontList)
		header.splice(
			header.indexOf("%AI5_FileFormat 14.0"),
			0,
			"%%DocumentFonts: " + fontList,
			"%%DocumentNeededFonts: " + fontList,
		)
	// Print each referenced tint once in setup. A single named ink can
	// supply multiple independent tints, even within one editable story.
	const styles = new Map<string, string>()
	const text = frames.length
		? textDocument(frames, w, h, fonts, (color) => {
				const key = paint(color)
				let name = styles.get(key)
				if (!name) {
					name = "Anon " + (styles.size + 1)
					styles.set(key, name)
				}
				return name
			})
		: ""
	const styleData = styles.size
		? lines("%AI5_Begin_NonPrinting", "Np", "%AI9_BeginArtStyles") +
			[...styles]
				.map(([ink, name]) =>
					lines(
						"/KnownStyle :",
						literal(name) + " /Name ,",
						"/SimpleStyle :",
						"0 O",
						ink,
						...appearance,
						"0 1 Xd",
						"/Paint ;",
						" /Def ;",
					),
				)
				.join("") +
			lines("%AI9_EndArtStyles", "%AI5_End_NonPrinting--")
		: ""
	const native =
		lines(...header) +
		lines("%%BeginProlog", "%%EndProlog", "%%BeginSetup") +
		styleData +
		boardData(canvas, documentProfile) +
		text +
		lines("%%EndSetup") +
		body +
		lines(
			"%%PageTrailer",
			"gsave annotatepage grestore showpage",
			"%%Trailer",
			"%%EOF",
		)
	const parts = native.split("\0")
	if (parts.length !== binary.length + 1)
		throw new TypeError("Invalid native binary framing")
	const length =
		native.length - binary.length + binary.reduce((n, b) => n + b.length, 0)
	const bytes = new Uint8Array(length)
	let offset = 0
	for (const [i, part] of parts.entries()) {
		bytes.set(ascii(part), offset)
		offset += part.length
		const payload = binary[i]
		if (payload) {
			bytes.set(payload, offset)
			offset += payload.length
		}
	}
	return { meta, native: bytes }
}
