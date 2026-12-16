// SPDX-License-Identifier: MPL-2.0
import { throwForPdfErrors } from "../diagnostics.ts"
import { dictionaryValue } from "../dictionary-lookup.ts"
import { builderSource, type PdfDocumentBuilder } from "../document-builder.ts"
import {
	createPdfResolver,
	inspectPdfContent,
	pdfValueName,
} from "../inspect.ts"
import type {
	PdfDictionary,
	PdfDocument,
	PdfIndirectValue,
	PdfStream,
} from "../objects.ts"
import { orderLayers } from "../page-layers.ts"
import { decodeStructureStream } from "../parser/filters.ts"
import { DecodeBudget } from "../parser/limits.ts"
import { isKind } from "../parser/syntax.ts"
import { assertCmykProfile, iccColorSpace, sameBytes } from "../icc.ts"
import { validatePdf } from "../validate.ts"
import {
	validateArtwork,
	type ArtworkDocument,
	type ArtworkItem,
	type ArtworkLayer,
} from "./artwork.ts"
import { ImageSources } from "./images.ts"
import { drawBuilder } from "./pdf-builder.ts"
import { getOptionalContentGroup } from "../optional-content.ts"
import { drawContent } from "./pdf-operators.ts"
import { concat, type Matrix } from "./pdf-path.ts"
import type { PdfArtworkOptions } from "./pdf-text.ts"

type Value = PdfIndirectValue | undefined
type Board = ArtworkDocument["artboards"][number]

function dictionary(v: Value): PdfDictionary {
	if (!isKind(v, "dictionary")) throw new TypeError("Expected a PDF dictionary")
	return v
}
function layerName(value: Value) {
	if (!isKind(value, "literal-string") && !isKind(value, "hex-string"))
		throw new TypeError("Expected a PDF layer name")
	const b = value.bytes
	if (b[0] === 254 && b[1] === 255)
		return new TextDecoder("utf-16be", { fatal: true }).decode(b)
	if (b[0] === 239 && b[1] === 187 && b[2] === 191)
		return new TextDecoder("utf-8", { fatal: true }).decode(b)
	if (b.some((n) => n > 127))
		throw new TypeError("Unsupported PDF layer name encoding")
	return new TextDecoder().decode(b)
}

interface Layer {
	name: string
	visible: boolean
	items: ArtworkLayer["items"][number][]
	above: Set<Layer>
}

/** Read semantic builder content or the public page descriptions of a compiled/parsed PDF. */
export function artworkFromPdf(
	source: PdfDocument | PdfDocumentBuilder,
	options: PdfArtworkOptions = {},
): ArtworkDocument {
	return readArtwork(source, options)
}

export function readArtwork(
	source: PdfDocument | PdfDocumentBuilder,
	options: PdfArtworkOptions,
	editingTarget?: PdfDocument,
): ArtworkDocument {
	let outputIntent: ArtworkDocument["outputIntent"]
	let blendingSpace: ArtworkDocument["blendingSpace"]
	const images = new ImageSources()
	const artboards: Board[] = []
	const layers: Layer[] = []
	const byGroup = new Map<object, Layer>()
	function add(name: string, visible = true) {
		const layer: Layer = {
			name,
			visible,
			items: [],
			above: new Set(),
		}
		usedNames.add(name)
		layers.push(layer)
		return layer
	}
	const usedNames = new Set<string>()
	let serial = 0
	function anonymousLayer() {
		let name: string
		do {
			name = "Layer " + ++serial
		} while (usedNames.has(name))
		return add(name)
	}
	let shared: Layer | undefined
	function beginPage(
		[x, y, r, t]: readonly [number, number, number, number],
		rotation: Value,
		unit = 1,
	) {
		const matrices: Record<number, Matrix> = {
			0: [1, 0, 0, 1, -x, -y],
			90: [0, -1, 1, 0, -y, r],
			180: [-1, 0, 0, -1, r, t],
			270: [0, 1, -1, 0, t, -x],
		}
		const angle =
			typeof rotation === "number" ? ((rotation % 360) + 360) % 360 : 0
		const rotationMatrix = matrices[angle]
		if (!rotationMatrix) throw new TypeError("Unsupported page rotation")
		const matrix = concat([unit, 0, 0, unit, 0, 0], rotationMatrix)
		const artboard = artboards.length
		const board = {
			name: "Page " + (artboard + 1),
			width: unit * (angle % 180 ? t - y : r - x),
			height: unit * (angle % 180 ? r - x : t - y),
		}
		artboards.push(board)
		let previous: Layer | undefined
		let plain: Layer | undefined
		function emit(item: ArtworkItem, group?: object) {
			// Anonymous runs between named layers have no cross-page identity.
			if (group) plain = undefined
			else
				plain ??= byGroup.size
					? anonymousLayer()
					: (shared ??= anonymousLayer())
			const layer = group ? byGroup.get(group) : plain
			if (!layer) throw new TypeError("Unknown layer membership")
			if (previous && previous !== layer) previous.above.add(layer)
			layer.items.push({ ...item, artboard })
			previous = layer
		}
		return {
			board,
			artboard,
			options,
			emit,
			matrix,
			images,
			editing: editingTarget !== undefined,
			outputIntent,
		}
	}
	function finish() {
		if (!layers.length) add("Layer 1")
		const artwork = {
			artboards,
			...(outputIntent ? { outputIntent } : {}),
			...(blendingSpace ? { blendingSpace } : {}),
			layers: orderLayers(layers).map(({ name, visible, items }) => ({
				name,
				visible,
				items,
			})),
		}
		validateArtwork(artwork)
		return artwork
	}

	const sourceView = "compile" in source ? builderSource(source) : undefined
	if (sourceView) {
		if (sourceView.outputIntent)
			outputIntent = {
				...sourceView.outputIntent,
				profile: Uint8Array.from(sourceView.outputIntent.profile),
			}
		const blend = sourceView.blendingSpace
		if (blend)
			blendingSpace =
				blend === "DeviceCMYK"
					? blend
					: { rgbProfile: Uint8Array.from(blend.rgbProfile) }
		const { pages, layers: plan, baseState } = sourceView
		const on = new Set(plan.on),
			off = new Set(plan.off)
		const ordered = new Set(plan.order)
		for (const group of [
			...plan.groups.filter((g) => !ordered.has(g)),
			...plan.order.toReversed(),
		]) {
			const { name, processingStep } = getOptionalContentGroup(group)
			if (processingStep)
				throw new TypeError(
					"Processing-step layers cannot be represented in artwork",
				)
			byGroup.set(
				group,
				add(name, on.has(group) || (baseState === "ON" && !off.has(group))),
			)
		}
		for (const page of pages) {
			const ctx = beginPage(page.mediaBox, page.rotation)
			const layout = drawBuilder(ctx, page.content)
			for (const layer of page.layers)
				drawBuilder(
					ctx,
					layer.content,
					plan.byName.get(layer.name)!.group,
					layout,
				)
		}
		return finish()
	}
	// Editing has already compiled and validated the exact public page to attach to.
	const doc = editingTarget ?? ("compile" in source ? source.compile() : source)
	if (!editingTarget) throwForPdfErrors(validatePdf(doc))
	const resolve = createPdfResolver(doc)
	const catalog = dictionary(resolve(doc.root))
	const field = (v: PdfDictionary | PdfStream | undefined, key: string) =>
		resolve(dictionaryValue(v, key))
	const oc = field(catalog, "OCProperties")
	if (oc) {
		const groups = field(dictionary(oc), "OCGs")
		const config = dictionary(field(dictionary(oc), "D"))
		if (!isKind(groups, "array")) throw new TypeError("Invalid OCG list")
		if (
			editingTarget &&
			(field(dictionary(oc), "Configs") ||
				["AS", "Locked", "RBGroups", "Intent"].some((key) =>
					field(config, key),
				))
		)
			throw new TypeError("Unsupported Illustrator layer configuration")
		const base = pdfValueName(field(config, "BaseState")) ?? "ON"
		if (base !== "ON" && base !== "OFF")
			throw new TypeError("Indeterminate layer visibility")
		for (const entry of groups.items) {
			const group = dictionary(resolve(entry))
			if (
				editingTarget &&
				(byGroup.has(group) || field(group, "Usage") || field(group, "Intent"))
			)
				throw new TypeError(
					"Unsupported Illustrator layer usage or duplicate layer",
				)
			if (field(group, "GTS_Metadata"))
				throw new TypeError(
					"Processing-step layers cannot be represented in artwork",
				)
			byGroup.set(group, add(layerName(field(group, "Name")), base === "ON"))
		}
		// Acrobat lists layers front to back. Use that as a tie-breaker when
		// layers never paint together, including empty layers.
		const order = field(config, "Order")
		if (isKind(order, "array")) {
			const rank = new Map<Layer, number>()
			for (const [i, v] of order.items.entries()) {
				const entry = resolve(v)
				if (
					editingTarget &&
					(!isKind(entry, "dictionary") || !byGroup.has(entry))
				)
					throw new TypeError("Expected a flat layer order")
				if (!isKind(entry, "dictionary")) continue
				const layer = byGroup.get(entry)
				if (layer) rank.set(layer, i)
			}
			layers.sort((a, b) => (rank.get(b) ?? -1) - (rank.get(a) ?? -1))
		}
		for (const key of ["ON", "OFF"]) {
			const entries = field(config, key)
			if (entries === undefined) continue
			if (!isKind(entries, "array"))
				throw new TypeError("Invalid layer visibility list")
			for (const ref of entries.items) {
				const layer = byGroup.get(dictionary(resolve(ref)))
				if (!layer) throw new TypeError("Unknown optional content group")
				layer.visible = key === "ON"
			}
		}
	}
	const budget = new DecodeBudget()
	const decode = (s: PdfStream) => decodeStructureStream(s, resolve, 0, budget)
	const intents = field(catalog, "OutputIntents")
	if (intents !== undefined) {
		if (!isKind(intents, "array") || intents.items.length !== 1)
			throw new TypeError("Unsupported output intents")
		const intent = dictionary(resolve(intents.items[0]))
		const profile = field(intent, "DestOutputProfile")
		if (
			!isKind(profile, "stream") ||
			field(profile, "N") !== 4 ||
			pdfValueName(field(intent, "S")) !== "GTS_PDFX"
		)
			throw new TypeError("Expected a CMYK PDF/X output profile")
		const bytes = decode(profile)
		assertCmykProfile(bytes)
		outputIntent = {
			profile: bytes,
			identifier: layerName(field(intent, "OutputConditionIdentifier")),
		}
	}
	function pageBlend(node: PdfDictionary) {
		const entry = field(node, "Group")
		if (entry === undefined) return
		const group = dictionary(entry)
		const cs = field(group, "CS")
		if (
			pdfValueName(field(group, "S")) !== "Transparency" ||
			field(group, "I") !== true ||
			field(group, "K") !== false
		)
			throw new TypeError("Unsupported page transparency group")
		if (pdfValueName(cs) === "DeviceCMYK") {
			if (blendingSpace && blendingSpace !== "DeviceCMYK")
				throw new TypeError("Conflicting page blending spaces")
			blendingSpace = "DeviceCMYK"
			return
		}
		if (
			isKind(cs, "array") &&
			pdfValueName(resolve(cs.items[0])) === "ICCBased"
		) {
			const profile = resolve(cs.items[1])
			if (isKind(profile, "stream") && field(profile, "N") === 3) {
				const bytes = decode(profile)
				if (
					iccColorSpace(bytes) !== "RGB " ||
					blendingSpace === "DeviceCMYK" ||
					(blendingSpace && !sameBytes(blendingSpace.rgbProfile, bytes))
				)
					throw new TypeError("Conflicting page blending spaces")
				blendingSpace = { rgbProfile: bytes }
				return
			}
		}
		throw new TypeError("Unsupported transparency blending space")
	}
	let remaining = 1_000_000
	function operations(streams: readonly Value[]) {
		const parts = streams.map((s) => {
			if (!isKind(s, "stream"))
				throw new TypeError("Invalid page content stream")
			return decodeStructureStream(s, resolve, 0, budget)
		})
		const bytes = new Uint8Array(
			parts.reduce((length, part) => length + part.length + 1, 0),
		)
		let offset = 0
		for (const part of parts) {
			bytes.set(part, offset)
			offset += part.length
			bytes[offset++] = 10
		}
		const ops = inspectPdfContent(bytes, remaining)
		remaining -= ops.length
		return ops
	}
	function page(
		node: PdfDictionary,
		media: Value,
		resources: Value,
		rotation: Value,
		crop: Value,
	) {
		if (!isKind(media, "array") || media.items.length !== 4)
			throw new TypeError("Expected a page MediaBox")
		const [x, y, r, t] = media.items.map((v) => {
			const n = resolve(v)
			if (typeof n !== "number") throw new TypeError("Invalid page coordinate")
			return n
		}) as [number, number, number, number]
		if (
			crop &&
			(!isKind(crop, "array") ||
				crop.items.length !== 4 ||
				crop.items.some((v, i) => resolve(v) !== resolve(media.items[i])))
		)
			throw new TypeError("A distinct CropBox needs clipping")
		const annotations = field(node, "Annots")
		if (
			annotations &&
			(!isKind(annotations, "array") || annotations.items.length)
		)
			throw new TypeError("Unsupported page annotations")
		const unit = field(node, "UserUnit") ?? 1
		if (typeof unit !== "number" || unit <= 0)
			throw new TypeError("Invalid page user unit")
		pageBlend(node)
		const ctx = beginPage([x, y, r, t], rotation, unit)
		const contents = field(node, "Contents")
		if (!contents) return
		const streams = isKind(contents, "array")
			? contents.items.map(resolve)
			: [contents]
		drawContent(
			{ ...ctx, field, resolve, operations, decode },
			operations(streams),
			resources ? dictionary(resources) : undefined,
			ctx.matrix,
		)
	}
	function walk(
		node: PdfDictionary,
		parent: Record<string, Value>,
		depth: number,
	) {
		if (depth > 256) throw new RangeError("Page tree is too deep")
		const media = field(node, "MediaBox") ?? parent.media
		const resources = field(node, "Resources") ?? parent.resources
		const rotation = field(node, "Rotate") ?? parent.rotation
		const crop = field(node, "CropBox") ?? parent.crop
		if (pdfValueName(field(node, "Type")) === "Page") {
			page(node, media, resources, rotation, crop)
			return
		}
		const kids = field(node, "Kids")
		if (!isKind(kids, "array")) throw new TypeError("Invalid page tree")
		for (const kid of kids.items)
			walk(
				dictionary(resolve(kid)),
				{ media, resources, rotation, crop },
				depth + 1,
			)
	}
	walk(dictionary(field(catalog, "Pages")), {}, 0)
	return finish()
}
