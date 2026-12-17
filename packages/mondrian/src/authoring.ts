// SPDX-License-Identifier: MPL-2.0
import { checkAlignment } from "./text-layout.ts"
import type { PdfColor, PdfPaintState } from "./color.ts"
import {
	createGraphicsContent,
	createTextContent,
	type PdfContent,
	type PdfFont,
	type PdfGraphicsBuilder,
	type PdfImage,
} from "./content.ts"

export type PdfPoint = readonly [x: number, y: number]
export interface PdfPathAnchor {
	readonly at: PdfPoint
	/** Absolute Bézier control points. */
	readonly incoming?: PdfPoint
	readonly outgoing?: PdfPoint
}
export interface PdfContour {
	readonly points: readonly PdfPathAnchor[]
	readonly closed: boolean
}
export interface PdfStroke<Color extends PdfColor = PdfColor> {
	readonly color: Color
	readonly width: number
	readonly cap?: "butt" | "round" | "square"
}
export type PdfPaint<Color extends PdfColor = PdfColor> = (
	| { readonly fill: Color; readonly stroke?: PdfStroke<Color> }
	| { readonly fill?: Color; readonly stroke: PdfStroke<Color> }
) & { readonly paintState?: PdfPaintState }

interface Named {
	readonly name?: string
}
interface Placement {
	readonly at: PdfPoint
	readonly width: number
	readonly height: number
}
export interface PdfPathGeometry extends PdfContour {
	readonly subpaths?: readonly PdfContour[]
	readonly fillRule?: "nonzero" | "evenodd"
}
export type PdfPathOptions = Named & PdfPaint & PdfPathGeometry
export type PdfRectangleOptions = Named & PdfPaint & Placement
export interface PdfGroupOptions extends Named {
	/** Closed contours in the same coordinate space as the children. No paint is applied. */
	readonly clip?: PdfPathGeometry
	readonly content: readonly PdfContent[]
}
export interface PdfImagePlacement extends Placement {
	readonly image: PdfImage
}

export interface PdfTextStyle {
	readonly font: PdfFont
	readonly size: number
	/** Omitting both paints retains the default text fill. */
	readonly fill?: PdfColor
	/** Stroke alone outlines the glyphs. Include fill to paint the interiors too. */
	readonly stroke?: PdfStroke
	readonly paintState?: PdfPaintState
}
export interface PdfTextFrame {
	/** Align each reference line and the editable paragraph within the frame. Defaults to left. */
	readonly align?: "left" | "center" | "right"
	readonly width: number
	readonly height: number
	/** Distance from the frame top to the first baseline. */
	readonly firstBaseline: number
	/** Preserve reference breaks or allow reflow in editable output. */
	readonly flow: "fixed" | "reflow"
}
export type PdfTextOptions = Named &
	PdfTextStyle & {
		/** First baseline in page coordinates. For framed text, X is the frame's left edge. */
		readonly at: PdfPoint
	} & (
		| {
				readonly text: string
				readonly lines?: never
				readonly leading?: never
				readonly frame?: never
		  }
		| {
				readonly lines: readonly string[]
				readonly leading: number
				readonly frame?: PdfTextFrame
				readonly text?: never
		  }
	)

export interface PdfTransformOptions {
	readonly translate?: PdfPoint
	/** Counterclockwise degrees about the local origin, before translation. */
	readonly rotate?: number
	/** Applied before rotation. */
	readonly scale?: number | PdfPoint
}
export type PdfMatrix = readonly [
	number,
	number,
	number,
	number,
	number,
	number,
]

function point(value: PdfPoint) {
	if (
		!Array.isArray(value) ||
		value.length !== 2 ||
		!Number.isFinite(value[0]) ||
		!Number.isFinite(value[1])
	)
		throw new TypeError("Expected two finite coordinates")
}
function positive(n: number, label: string) {
	if (!Number.isFinite(n) || n <= 0)
		throw new RangeError(label + " must be positive and finite")
}
function dimensions({ width, height }: { width: number; height: number }) {
	positive(width, "Width")
	positive(height, "Height")
}
export function itemName(name: string | undefined) {
	if (name === undefined) return {}
	if (typeof name !== "string" || !name.trim() || name.includes("\0"))
		throw new TypeError("Expected a nonempty name without NUL")
	return { name }
}

export function transformMatrix(
	input: PdfMatrix | PdfTransformOptions,
): PdfMatrix {
	if ("length" in input) {
		if (
			!Array.isArray(input) ||
			input.length !== 6 ||
			!Array.from(input).every(Number.isFinite)
		)
			throw new TypeError("Content matrix must contain six finite numbers")
		return Object.freeze([...input]) as PdfMatrix
	}
	const { translate = [0, 0], rotate = 0, scale = 1 } = input
	if (
		input.translate === undefined &&
		input.rotate === undefined &&
		input.scale === undefined
	)
		throw new TypeError("Expected translate, rotate or scale")
	point(translate)
	const factors: PdfPoint = typeof scale === "number" ? [scale, scale] : scale
	point(factors)
	if (!Number.isFinite(rotate))
		throw new TypeError("Expected a finite rotation")
	const angle = rotate % 360
	const radians = (angle * Math.PI) / 180
	// Preserve axis alignment through exact quarter turns.
	const c = angle % 90 === 0 ? Math.round(Math.cos(radians)) : Math.cos(radians)
	const s = angle % 90 === 0 ? Math.round(Math.sin(radians)) : Math.sin(radians)
	const [x, y] = factors
	return Object.freeze([c * x, s * x, -s * y, c * y, ...translate] as const)
}

export function textContent(owner: symbol, options: PdfTextOptions) {
	const { at, font, size, fill, stroke, paintState, frame, leading } = options
	point(at)
	const lines = options.lines === undefined ? [options.text] : options.lines
	if (
		!Array.isArray(lines) ||
		!lines.length ||
		Array.from(lines).some(
			(line) =>
				typeof line !== "string" || /[\r\n]/u.test(line) || line.includes("\0"),
		)
	)
		throw new TypeError(
			"Expected individual text lines without line breaks or NUL",
		)
	if (options.lines !== undefined) {
		if (options.text !== undefined)
			throw new TypeError("Supply either text or lines")
		positive(options.leading, "Leading")
		if (frame !== undefined) {
			dimensions(frame)
			checkAlignment(frame.align)
			positive(frame.firstBaseline, "First baseline")
			if (frame.flow !== "fixed" && frame.flow !== "reflow")
				throw new TypeError("Expected fixed or reflow")
			if (
				frame.firstBaseline + (lines.length - 1) * options.leading >=
				frame.height
			)
				throw new RangeError("All baselines must fit within the frame")
		}
	} else if (leading !== undefined || frame !== undefined)
		throw new TypeError("Leading and frame require lines")
	return createTextContent(
		owner,
		(t) => {
			t.font(font, size)
			if (paintState !== undefined) t.paintState(paintState)
			if (fill !== undefined) t.fillColor(fill)
			if (stroke !== undefined) {
				t.strokeColor(stroke.color)
					.lineWidth(stroke.width)
					.lineCap(stroke.cap ?? "butt")
					.renderingMode(fill === undefined ? 1 : 2)
			}
			t.moveText(...at)
			if (leading !== undefined) t.leading(leading)
			lines.forEach((line, i) => {
				if (i) t.nextLine()
				t.show(line)
			})
		},
		{
			...itemName(options.name),
			...(frame === undefined
				? {}
				: {
						frame: Object.freeze({
							width: frame.width,
							height: frame.height,
							firstBaseline: frame.firstBaseline,
							flow: frame.flow,
							...(frame.align === undefined ? {} : { align: frame.align }),
						}),
					}),
		},
	)
}

interface PathSink {
	moveTo(x: number, y: number): void
	lineTo(x: number, y: number): void
	curveTo(
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		x: number,
		y: number,
	): void
	closePath(): void
}

function segment(g: PathSink, from: PdfPathAnchor, to: PdfPathAnchor) {
	if (from.outgoing || to.incoming)
		g.curveTo(
			...(from.outgoing ?? from.at),
			...(to.incoming ?? to.at),
			...to.at,
		)
	else g.lineTo(...to.at)
}
function checkContour({ points, closed }: PdfContour) {
	if (
		typeof closed !== "boolean" ||
		!Array.isArray(points) ||
		points.length < 2
	)
		throw new TypeError("Expected a closed flag and at least two anchors")
	for (const p of points) {
		point(p.at)
		if (p.incoming !== undefined) point(p.incoming)
		if (p.outgoing !== undefined) point(p.outgoing)
	}
}
export function traceContour(g: PathSink, { points, closed }: PdfContour) {
	const first: PdfPathAnchor = points[0]!,
		last: PdfPathAnchor = points[points.length - 1]!
	g.moveTo(...first.at)
	for (let i = 1; i < points.length; i++) segment(g, points[i - 1]!, points[i]!)
	if (closed) {
		if (last.outgoing || first.incoming) segment(g, last, first)
		g.closePath()
	}
}

function checkGeometry(path: PdfPathGeometry) {
	checkContour(path)
	if (path.subpaths !== undefined) {
		if (!Array.isArray(path.subpaths))
			throw new TypeError("Expected an array of subpaths")
		for (const part of path.subpaths) checkContour(part)
	}
}

export function checkClip(path: PdfPathGeometry) {
	checkGeometry(path)
	if (!path.closed || path.subpaths?.some((part) => !part.closed))
		throw new TypeError("Expected closed clipping contours")
	if (
		path.fillRule !== undefined &&
		path.fillRule !== "evenodd" &&
		path.fillRule !== "nonzero"
	)
		throw new TypeError("Expected clipping rule nonzero or evenodd")
}

// Keep only geometry, without retaining a caller's mutable points or path paint.
export function mapGeometry(
	path: PdfPathGeometry,
	map: (p: PdfPoint) => PdfPoint,
): PdfPathGeometry {
	const contour = ({ points, closed }: PdfContour) => ({
		closed,
		points: points.map((p) => ({
			at: map(p.at),
			...(p.incoming && { incoming: map(p.incoming) }),
			...(p.outgoing && { outgoing: map(p.outgoing) }),
		})),
	})
	return {
		...contour(path),
		...(path.subpaths && { subpaths: path.subpaths.map(contour) }),
		...(path.fillRule && { fillRule: path.fillRule }),
	}
}

function paintContent(
	owner: symbol,
	options: Named & PdfPaint,
	draw: (g: PdfGraphicsBuilder) => void,
	rule?: PdfPathOptions["fillRule"],
) {
	const { fill, stroke, paintState } = options
	if (fill === undefined && stroke === undefined)
		throw new TypeError("Expected a fill or stroke")
	return createGraphicsContent(
		owner,
		(g) => {
			if (paintState !== undefined) g.paintState(paintState)
			if (fill !== undefined) g.fillColor(fill)
			if (stroke !== undefined)
				g.strokeColor(stroke.color)
					.lineWidth(stroke.width)
					.lineCap(stroke.cap ?? "butt")
			draw(g)
			if (fill === undefined) g.stroke()
			else if (stroke === undefined) g.fill(rule)
			else g.fillAndStroke(rule)
		},
		itemName(options.name),
	)
}

export function pathContent(owner: symbol, options: PdfPathOptions) {
	checkGeometry(options)
	return paintContent(
		owner,
		options,
		(g) => {
			traceContour(g, options)
			for (const subpath of options.subpaths ?? []) traceContour(g, subpath)
		},
		options.fillRule,
	)
}
export function rectangleContent(owner: symbol, options: PdfRectangleOptions) {
	point(options.at)
	dimensions(options)
	return paintContent(owner, options, (g) =>
		g.rectangle(...options.at, options.width, options.height),
	)
}

export function imageContent(owner: symbol, options: PdfImagePlacement) {
	point(options.at)
	dimensions(options)
	return createGraphicsContent(owner, (g) =>
		g.drawImage(options.image, ...options.at, options.width, options.height),
	)
}
