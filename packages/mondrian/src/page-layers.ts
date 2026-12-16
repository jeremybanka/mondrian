// SPDX-License-Identifier: MPL-2.0
import { getContentRecord, type PdfContent } from "./content.ts"
import {
	createOptionalContentGroup,
	type PdfOptionalContentConfiguration,
	type PdfOptionalContentGroup,
} from "./optional-content.ts"

/** One page's contribution to a named, document-wide layer. */
export interface PdfPageLayer {
	readonly name: string
	/** Defaults to visible unless another page specifies the initial state. */
	readonly visible?: boolean
	readonly content: readonly PdfContent[]
}

export function copyPageLayers(
	owner: symbol,
	layers: readonly PdfPageLayer[],
): readonly PdfPageLayer[] {
	if (!Array.isArray(layers))
		throw new TypeError("PDF page layers must be an array")
	const names = new Set<string>()
	return Array.from(layers, (layer: PdfPageLayer) => {
		if (typeof layer?.name !== "string" || !layer.name.trim())
			throw new TypeError("A PDF page layer requires a nonempty name")
		const { name, visible, content } = layer
		if (names.has(name))
			throw new TypeError("Duplicate layer on the same page: " + name)
		names.add(name)
		if (visible !== undefined && typeof visible !== "boolean")
			throw new TypeError("Expected boolean visibility for layer " + name)
		if (!Array.isArray(content))
			throw new TypeError("Expected a content array for layer " + name)
		for (const item of content) {
			if (getContentRecord(item).owner !== owner)
				throw new TypeError(
					"PDF layer content belongs to another document builder",
				)
		}
		return {
			name,
			...(visible === undefined ? {} : { visible }),
			content: [...content],
		}
	})
}

// Each page constrains the relative order of the layers it uses. Keep the
// preferred order (including empty layers) whenever it already satisfies them.
export function orderLayers<T extends { above: ReadonlySet<T> }>(
	layers: T[],
): T[] {
	const below = new Map<T, number>()
	const layersSeen = new Set<T>()
	let ordered = true
	for (const layer of layers) {
		for (const next of layer.above) {
			if (layersSeen.has(next)) ordered = false
			below.set(next, (below.get(next) ?? 0) + 1)
		}
		layersSeen.add(layer)
	}
	if (ordered) return layers
	const result = layers.filter((layer) => !below.has(layer))
	for (const layer of result) {
		for (const next of layer.above) {
			const count = below.get(next)! - 1
			below.set(next, count)
			if (count === 0) result.push(next)
		}
	}
	if (result.length !== layers.length)
		throw new TypeError(
			"Interleaved PDF layers cannot preserve paint order on a single layer stack",
		)
	return result
}

export interface Layer {
	group: PdfOptionalContentGroup
	visible: boolean | undefined
	above: Set<Layer>
}

// Resolve only pages in the final tree. Creating or replacing a page must
// never register unused layers or affect the next compile.
export function planPageLayers(
	owner: symbol,
	pages: readonly { layers: readonly PdfPageLayer[] }[],
	manual: readonly PdfOptionalContentGroup[],
	config: PdfOptionalContentConfiguration,
) {
	const byName = new Map<string, Layer>()
	for (const page of pages) {
		let previous: Layer | undefined
		for (const { name, visible } of page.layers) {
			let layer = byName.get(name)
			if (!layer) {
				layer = {
					group: createOptionalContentGroup(owner, { name }),
					visible,
					above: new Set(),
				}
				byName.set(name, layer)
			} else if (visible !== undefined) {
				if (layer.visible !== undefined && layer.visible !== visible)
					throw new TypeError(
						"Conflicting initial visibility for layer " + name,
					)
				layer.visible = visible
			}
			previous?.above.add(layer)
			previous = layer
		}
	}
	const layers = orderLayers([...byName.values()])
	const groups = layers.map((layer) => layer.group)
	const on = [...(config.on ?? [])]
	const off = [...(config.off ?? [])]
	for (const layer of layers) {
		if (layer.visible === false) {
			if (config.baseState === "ON") off.push(layer.group)
		} else if (config.baseState === "OFF") on.push(layer.group)
	}
	return {
		byName,
		groups: [...manual, ...groups],
		on,
		off,
		order: [...groups.toReversed(), ...(config.order ?? manual)],
	}
}
