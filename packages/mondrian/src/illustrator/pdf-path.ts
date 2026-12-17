// SPDX-License-Identifier: MPL-2.0
import type { PdfPathGeometry } from "../authoring.ts"
import type { PdfColor, PdfPaintState } from "../color.ts"
import type {
	ArtworkAnchor,
	ArtworkContour,
	ArtworkItem,
	ArtworkPoint,
} from "./artwork.ts"

export type Matrix = readonly [number, number, number, number, number, number]
export type Box = readonly [number, number, number, number]
export const identity: Matrix = [1, 0, 0, 1, 0, 0]

export function concat(
	[a, b, c, d, e, f]: Matrix,
	[u, v, w, x, y, z]: Matrix,
): Matrix {
	return [
		a * u + c * v,
		b * u + d * v,
		a * w + c * x,
		b * w + d * x,
		a * y + c * z + e,
		b * y + d * z + f,
	]
}
export function point(
	[a, b, c, d, e, f]: Matrix,
	x: number,
	y: number,
): ArtworkPoint {
	return [a * x + c * y + e, b * x + d * y + f]
}

export interface PaintState {
	matrix: Matrix
	fill: PdfColor
	stroke: PdfColor
	width: number
	cap: "round" | "square" | "butt"
	join: number
	miter: number
	dashed: boolean
	paintState?: PdfPaintState
}

export function strokeStyle(s: PaintState) {
	const [a, b, c, d] = s.matrix
	const scale = Math.hypot(a, b)
	if (
		!scale ||
		Math.abs(scale - Math.hypot(c, d)) > scale * 1e-10 ||
		Math.abs(a * c + b * d) > scale * scale * 1e-10
	)
		throw new TypeError("A nonuniform or sheared stroke needs an outline")
	if (!s.width)
		throw new TypeError("Device hairlines have no fixed artwork width")
	if (s.dashed || s.join !== 0 || s.miter !== 10)
		throw new TypeError("Unsupported dash, line join or miter limit")
	return { color: s.stroke, width: s.width * scale, cap: s.cap }
}

function same(a: ArtworkPoint, b: ArtworkPoint) {
	return a[0] === b[0] && a[1] === b[1]
}

// PDF constructs the current path in page space, outside the q/Q graphics stack.
// Each segment captures the CTM in effect when its coordinates were supplied.
export class PdfPath {
	private prior: ArtworkContour[] = []
	points: ArtworkAnchor[] = []
	closed = false
	rectangle: Box | undefined

	move(at: ArtworkPoint) {
		if (this.points.length > 1)
			this.prior.push({ points: this.points, closed: this.closed })
		this.closed = false
		this.rectangle = undefined
		this.points = [{ at }]
	}
	line(at: ArtworkPoint, outgoing?: ArtworkPoint, incoming?: ArtworkPoint) {
		const last = this.points.at(-1)
		if (!last || this.closed) throw new TypeError("Expected an open subpath")
		if (outgoing) this.points[this.points.length - 1] = { ...last, outgoing }
		this.points.push(incoming ? { at, incoming } : { at })
	}
	rect(matrix: Matrix, x: number, y: number, w: number, h: number) {
		this.move(point(matrix, x, y))
		this.line(point(matrix, x + w, y))
		this.line(point(matrix, x + w, y + h))
		this.line(point(matrix, x, y + h))
		this.close()
		if (
			!this.prior.length &&
			((matrix[1] === 0 && matrix[2] === 0) ||
				(matrix[0] === 0 && matrix[3] === 0))
		) {
			const [x0, y0] = this.points[0]!.at,
				[x1, y1] = this.points[2]!.at
			if (x0 !== x1 && y0 !== y1)
				this.rectangle = [
					Math.min(x0, x1),
					Math.min(y0, y1),
					Math.max(x0, x1),
					Math.max(y0, y1),
				]
		}
	}
	close() {
		const first = this.points[0],
			last = this.points.at(-1)
		if (!first || !last) throw new TypeError("No path to close")
		// A final cubic ending on its first anchor owns the first incoming handle.
		if (this.points.length > 2 && same(first.at, last.at)) {
			if (last.incoming) this.points[0] = { ...first, incoming: last.incoming }
			this.points.pop()
		}
		this.closed = true
	}
	geometry(evenOdd: boolean): PdfPathGeometry {
		const contours = [
			...this.prior,
			{ points: this.points, closed: this.closed },
		]
		return {
			...contours[0]!,
			...(this.prior.length ? { subpaths: contours.slice(1) } : {}),
			...(evenOdd ? { fillRule: "evenodd" as const } : {}),
		}
	}
	paint(
		state: PaintState,
		fill: boolean,
		stroke: boolean,
		evenOdd: boolean,
	): ArtworkItem {
		if (this.points.length < 2) throw new TypeError("Expected a nonempty path")
		const paint = stroke
			? { stroke: strokeStyle(state), ...(fill ? { fill: state.fill } : {}) }
			: { fill: state.fill }
		const overlap =
			state.paintState &&
			((fill && state.paintState.fillOverprint) ||
				(stroke && state.paintState.strokeOverprint))
				? { paintState: state.paintState }
				: {}
		if (this.rectangle) {
			const [x, y, r, t] = this.rectangle
			return {
				kind: "rectangle",
				at: [x, y],
				width: r - x,
				height: t - y,
				...paint,
				...overlap,
			}
		}
		return {
			kind: "path",
			...this.geometry(evenOdd),
			...paint,
			...overlap,
		}
	}
}
