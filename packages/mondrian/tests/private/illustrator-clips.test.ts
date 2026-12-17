// SPDX-License-Identifier: MPL-2.0
import { expect, it } from "vite-plus/test"
import { parsePdf, serializePdf, rgb } from "mondrian.pdf"
import {
	artworkFromPdf,
	compileIllustratorPdf,
	compileIllustratorPdfAsync,
	withIllustratorEditing,
} from "mondrian.pdf/illustrator"
import { compileIllustratorPdfAsync as browser } from "../../src/illustrator-browser.ts"
import {
	roundedClips,
	compoundClips,
	rotatedClip,
} from "../../examples/illustrator-vector-clips.ts"
import { extract } from "./fixtures/illustrator-native.ts"

it("keeps both source children before each unpainted eight-anchor native mask", async () => {
	const art = roundedClips()
	const file = serializePdf(await compileIllustratorPdfAsync(art))
	expect(serializePdf(await browser(art))).toEqual(file)
	const { native } = extract(file)
	const groups = [...native.matchAll(/^q\r(.*?)\rh\rW\rn\rQ\r/gmsu)]
	expect(groups).toHaveLength(2)
	for (const [, group] of groups) {
		expect(group).toMatch(/XMLUID : \(Tile.*XMLUID : \(Band.*8 As/su)
		const mask = group!.slice(group!.lastIndexOf("8 As"))
		expect(mask.match(/ C$/gmu)).toHaveLength(4)
		expect(mask).not.toMatch(/^[fsb]$/gmu)
	}
	expect(groups[0]![1]).toMatch(/ 32 -100 C$/u)
	expect(groups[1]![1]).toMatch(/ 172 -100 C$/u)
})

it("terminates each native compound subpath with h W n, while the public clip consumes both at once", () => {
	const file = serializePdf(compileIllustratorPdf(compoundClips()))
	const { native } = extract(file)
	const masks = [...native.matchAll(/([01]) XR\r\*u\r(.*?)\r\*U\rQ/gsu)]
	expect(masks.map((m) => m[1])).toEqual(["1", "0", "0"])
	for (const m of masks) expect(m[2]!.match(/h\rW\rn/gu)).toHaveLength(2)
	expect(masks[1]![2]).toContain("200 -80 m\r240 -80 L\r240 -40 L\r200 -40 L")
	expect(masks[2]![2]).toContain("340 -40 m\r380 -40 L\r380 -80 L\r340 -80 L")
	expect(
		Buffer.from(file)
			.toString("latin1")
			.match(/^W\*? n$/gmu),
	).toEqual(["W* n", "W n", "W n"])
})

it("keeps the rotated image, ribbon and live label inside one mask through either PDF bridge", async () => {
	const builder = rotatedClip()
	const items = [builder, parsePdf(builder.serialize())].map(
		(source) => artworkFromPdf(source).layers[0]!.items[1]!,
	)
	for (const group of items) {
		expect(group).toMatchObject({
			kind: "group",
			items: [
				{ kind: "image" },
				{ kind: "path" },
				{ kind: "pointText", text: "Sea glass" },
			],
		})
	}
	if (items[0]!.kind !== "group" || items[1]!.kind !== "group")
		throw new Error("Missing group")
	expect(items[0]!.clip).toEqual(items[1]!.clip)
	const { native } = extract(
		serializePdf(await withIllustratorEditing(builder)),
	)
	expect(native).toMatch(
		/\/AI11Text :.*8 As.*66\.412678\d+ -133\.291796\d+ m.*60\.109630\d+ -135\.339780\d+ 66\.412678\d+ -133\.291796\d+ C\rh\rW\rn\rQ/su,
	)
})

it("places the closing handles and hole on a shorter second artboard", () => {
	const art = compoundClips()
	const file = serializePdf(
		compileIllustratorPdf({
			artboards: [{ name: "First", width: 64, height: 180 }, ...art.artboards],
			layers: [
				{
					name: "Masks",
					items: [
						{
							kind: "rectangle",
							at: [0, 0],
							width: 20,
							height: 20,
							fill: rgb(0, 0, 0),
						},
						{ ...art.layers[1]!.items[0]!, artboard: 1 },
					],
				},
			],
		}),
	)
	const { native } = extract(file)
	expect(native).toContain("132 -100 m")
	expect(native).toContain(
		"120 -94.62741699796952 125.37258300203048 -100 132 -100 C",
	)
	expect(native).toContain("160 -80 m\r200 -80 L\r200 -40 L\r160 -40 L")
})
