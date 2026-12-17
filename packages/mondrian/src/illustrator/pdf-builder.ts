// SPDX-License-Identifier: MPL-2.0
import { itemName, mapGeometry } from "../authoring.ts"
import {
	getContentRecord,
	getImageRecord,
	getFontRecord,
	type PdfContent,
} from "../content.ts"
import type { ImageSources } from "./images.ts"
import type { PdfOptionalContentGroup } from "../optional-content.ts"
import type { ArtworkDocument, ArtworkItem } from "./artwork.ts"
import { initialState, formClip, mappedFont } from "./pdf-operators.ts"
import { PdfPath, point, concat, type Matrix } from "./pdf-path.ts"
import { PdfText, type PdfArtworkOptions } from "./pdf-text.ts"

interface Context {
	images: ImageSources
	board: ArtworkDocument["artboards"][number]
	artboard: number
	matrix: Matrix
	options: PdfArtworkOptions
	editing: boolean
	outputIntent?: ArtworkDocument["outputIntent"]
	emit: (item: ArtworkItem, layer?: PdfOptionalContentGroup) => void
}

// Containers scope the CTM and text layout. Only legacy text callbacks
// carry layout between siblings. Each fragment scopes its own paint.
export function drawBuilder(
	ctx: Context,
	content: readonly PdfContent[],
	layer?: PdfOptionalContentGroup,
	layout = {
		leading: 0,
		characterSpacing: 0,
		wordSpacing: 0,
		horizontalScale: 100,
		rise: 0,
	},
	forms = 0,
	depth = 0,
) {
	if (depth > 256) throw new RangeError("Content nesting limit exceeded")
	for (const handle of content) {
		const record = getContentRecord(handle)
		if (record.kind === "optional-content") {
			if (layer && layer !== record.group)
				throw new TypeError("Unsupported optional content membership")
			drawBuilder(ctx, record.content, record.group, layout, forms, depth + 1)
			continue
		}
		if (record.kind === "group") {
			const items: ArtworkItem[] = []
			drawBuilder(
				{
					...ctx,
					emit(item, childLayer) {
						if (layer !== childLayer)
							throw new TypeError("An artwork group cannot span layers")
						items.push(item)
					},
				},
				record.content,
				layer,
				layout,
				forms,
				depth + 1,
			)
			ctx.emit(
				{
					kind: "group",
					items,
					...itemName(record.name),
					...(record.clip && {
						clip: mapGeometry(record.clip, (p) => point(ctx.matrix, ...p)),
					}),
				},
				layer,
			)
			continue
		}
		if (record.kind === "transform" || record.kind === "form") {
			const matrix = concat(ctx.matrix, record.matrix)
			if (record.kind === "transform")
				drawBuilder(
					{ ...ctx, matrix },
					record.content,
					layer,
					layout,
					forms,
					depth + 1,
				)
			else {
				if (forms >= 32) throw new RangeError("Form nesting limit exceeded")
				const check = formClip(ctx.board, matrix, record.bbox)
				drawBuilder(
					{
						...ctx,
						matrix,
						emit(item, childLayer) {
							ctx.emit(check(item), childLayer)
						},
					},
					record.content,
					layer,
					layout,
					forms + 1,
					depth + 1,
				)
			}
			continue
		}
		const state = initialState(ctx.matrix)
		const authored = record.kind === "text" ? record.authored : undefined
		if (!authored) Object.assign(state, layout)
		const name = itemName(record.kind === "text" ? authored?.name : record.name)
		let path = new PdfPath()
		const text = new PdfText(ctx.editing)
		for (const op of record.operations) {
			switch (op.op) {
				case "fillColor":
					state.fill = op.color
					break
				case "strokeColor":
					state.stroke = op.color
					break
				case "paintState":
					state.paintState = op.state
					break
				case "lineWidth":
					state.width = op.width
					break
				case "lineCap":
					state.cap = op.cap
					break
				case "concatMatrix":
					state.matrix = concat(state.matrix, [
						op.a,
						op.b,
						op.c,
						op.d,
						op.e,
						op.f,
					])
					break
				case "moveTo":
					path.move(point(state.matrix, op.x, op.y))
					break
				case "lineTo":
					path.line(point(state.matrix, op.x, op.y))
					break
				case "curveTo": {
					const at = (i: number) =>
						point(state.matrix, op.points[i]!, op.points[i + 1]!)
					path.line(at(4), at(0), at(2))
					break
				}
				case "rectangle":
					path.rect(state.matrix, op.x, op.y, op.width, op.height)
					break
				case "closePath":
					path.close()
					break
				case "fill":
				case "stroke":
				case "fillAndStroke":
					ctx.emit(
						{
							...path.paint(
								state,
								op.op !== "stroke",
								op.op !== "fill",
								op.op !== "stroke" && op.rule === "evenodd",
							),
							...name,
						},
						layer,
					)
					path = new PdfPath()
					break
				case "drawImage": {
					if (state.paintState?.fillOverprint)
						throw new TypeError("Unsupported image overprint")
					const image = getImageRecord(op.image)
					const source = ctx.images.get(op.image, () => {
						const data = {
							width: image.width,
							height: image.height,
							data: Uint8Array.from(image.bytes),
							...(image.alpha ? { alpha: Uint8Array.from(image.alpha) } : {}),
						}
						return image.encoding === "jpeg"
							? data.data
							: image.sourceProfile
								? {
										...data,
										sourceProfile: Uint8Array.from(image.sourceProfile),
										...(image.renderingIntent
											? { renderingIntent: image.renderingIntent }
											: {}),
									}
								: { ...data, destinationProfile: ctx.outputIntent!.profile }
					})
					ctx.emit(
						{
							kind: "image",
							source,
							matrix: concat(state.matrix, [
								op.width,
								0,
								0,
								op.height,
								op.x,
								op.y,
							]),
						},
						layer,
					)
					break
				}
				case "font": {
					const face = getFontRecord(op.font).baseFont
					if (!face || face === "Symbol" || face === "ZapfDingbats")
						throw new TypeError("Expected a simple WinAnsi font")
					state.font = mappedFont(face, ctx.options)
					state.size = op.size
					break
				}
				case "leading":
					state.leading = op.value
					break
				case "moveText":
					text.move(op.x, op.y)
					break
				case "setTextMatrix":
					text.position([op.a, op.b, op.c, op.d, op.e, op.f])
					break
				case "nextLine":
					text.move(0, -state.leading, true)
					break
				case "show":
					text.show(op.text.bytes, state, op.source)
					break
				case "characterSpacing":
				case "wordSpacing":
				case "rise":
				case "horizontalScale":
				case "renderingMode":
					if (op.op === "renderingMode") state.renderingMode = op.mode
					else state[op.op] = op.value
					break
				default:
					throw new TypeError(
						"Unsupported builder operation " +
							JSON.stringify(op satisfies never),
					)
			}
		}
		if (path.points.length) throw new TypeError("Unfinished path")
		if (record.kind === "text") {
			if (!authored)
				layout = {
					leading: state.leading,
					characterSpacing: state.characterSpacing ?? 0,
					wordSpacing: state.wordSpacing ?? 0,
					rise: state.rise ?? 0,
					horizontalScale: state.horizontalScale ?? 100,
				}
			const frame = authored?.frame
			const scale = Math.sqrt(
				Math.abs(ctx.matrix[0] * ctx.matrix[3] - ctx.matrix[1] * ctx.matrix[2]),
			)
			const options = frame
				? {
						areaText: () => ({
							width: frame.width * scale,
							height: frame.height * scale,
							firstBaseline: frame.firstBaseline * scale,
							flow: frame.flow,
							...(frame.align && { align: frame.align }),
						}),
					}
				: ctx.options
			text.finish(ctx.board, ctx.artboard, options, (item) =>
				ctx.emit({ ...item, ...name }, layer),
			)
		}
	}
	return layout
}
