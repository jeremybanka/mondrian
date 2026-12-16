// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { rgb, serializePdf } from "../src/index.ts"
import {
	type ArtworkDocument,
	type ArtworkItem,
	compileArtworkPdf,
	compileIllustratorPdf,
	serializeIllustratorScript,
} from "../src/illustrator.ts"

const stems = [
	[110, 268, 124, 292, 127, 327, 115, 371],
	[120, 296, 140, 314, 149, 337, 146, 357],
	[123, 326, 110, 335, 99, 349, 97, 369],
	[182, 256, 196, 282, 198, 316, 191, 355],
	[196, 297, 213, 308, 226, 330, 226, 350],
	[195, 314, 182, 325, 179, 335, 176, 344],
] as const

const font = "DejaVuSans"
const ink = rgb(0.1, 0.23, 0.19)

export const coastalGarden: ArtworkDocument = {
	artboards: [{ name: "Coastal Garden", width: 612, height: 672 }],
	layers: [
		{
			name: "Paper",
			items: [
				{
					kind: "rectangle",
					name: "Paper",
					at: [0, 0],
					width: 612,
					height: 672,
					fill: rgb(0.98, 0.96, 0.9),
				},
			],
		},
		{
			name: "Illustration",
			items: [
				{
					kind: "rectangle",
					name: "Sky",
					at: [52, 236],
					width: 508,
					height: 248,
					fill: rgb(0.9, 0.92, 0.83),
				},
				{
					kind: "path",
					name: "Sun",
					closed: true,
					fill: rgb(0.96, 0.67, 0.4),
					points: [
						{ at: [485, 413], incoming: [485, 392], outgoing: [485, 434] },
						{ at: [447, 451], incoming: [468, 451], outgoing: [426, 451] },
						{ at: [409, 413], incoming: [409, 434], outgoing: [409, 392] },
						{ at: [447, 375], incoming: [426, 375], outgoing: [468, 375] },
					],
				},
				{
					kind: "path",
					name: "Distant ridge",
					closed: true,
					fill: rgb(0.66, 0.79, 0.72),
					points: [
						{ at: [52, 339], outgoing: [127, 358] },
						{ at: [248, 346], incoming: [180, 337], outgoing: [360, 359] },
						{ at: [560, 387], incoming: [431, 402] },
						{ at: [560, 236] },
						{ at: [52, 236] },
					],
				},
				{
					kind: "path",
					name: "Middle ridge",
					closed: true,
					fill: rgb(0.37, 0.58, 0.51),
					points: [
						{ at: [52, 315], outgoing: [119, 331] },
						{ at: [280, 306], incoming: [194, 290], outgoing: [374, 324] },
						{ at: [560, 335], incoming: [452, 369] },
						{ at: [560, 236] },
						{ at: [52, 236] },
					],
				},
				{
					kind: "path",
					name: "Foreground",
					closed: true,
					fill: rgb(0.14, 0.35, 0.29),
					points: [
						{ at: [52, 278], outgoing: [159, 306] },
						{ at: [305, 253], incoming: [217, 239], outgoing: [414, 271] },
						{ at: [560, 284], incoming: [488, 308] },
						{ at: [560, 236] },
						{ at: [52, 236] },
					],
				},
				...stems.map(([x, y, x1, y1, x2, y2, endX, endY], i): ArtworkItem => ({
					kind: "path",
					name: `Stem ${i + 1}`,
					closed: false,
					points: [
						{ at: [x, y], outgoing: [x1, y1] },
						{ at: [endX, endY], incoming: [x2, y2] },
					],
					stroke: { color: rgb(0.95, 0.91, 0.73), width: 1.2, cap: "round" },
				})),
				...stems.map((stem, i): ArtworkItem => ({
					kind: "rectangle",
					name: `Flower ${i + 1}`,
					at: [stem[6] - 4, stem[7] - 2],
					width: 8,
					height: 7,
					fill: rgb(0.91, 0.73, 0.57),
				})),
				{
					kind: "path",
					name: "Divider",
					closed: false,
					points: [{ at: [52, 190] }, { at: [560, 190] }],
					stroke: { color: rgb(0.71, 0.75, 0.63), width: 0.7, cap: "round" },
				},
			],
		},
		{
			name: "Typography",
			items: [
				{
					kind: "pointText",
					name: "Series",
					text: "FIELD NOTES",
					at: [52, 617],
					font,
					size: 12,
					fill: rgb(0.28, 0.4, 0.33),
				},
				{
					kind: "pointText",
					name: "Title",
					text: "Coastal garden",
					at: [48, 554],
					font,
					size: 57,
					fill: ink,
				},
				{
					kind: "pointText",
					name: "Subtitle",
					text: "A planting guide for wind and salt",
					at: [52, 518],
					font,
					size: 19,
					fill: rgb(0.16, 0.33, 0.27),
				},
				{
					kind: "pointText",
					name: "Caption",
					text: "Café terrace and seaward border",
					at: [52, 213],
					font,
					size: 11,
					fill: rgb(0.29, 0.4, 0.34),
				},
				{
					kind: "areaText",
					name: "Planting advice",
					at: [52, 153],
					font,
					size: 17,
					fill: ink,
					leading: 25,
					width: 422,
					height: 112,
					firstBaseline: 16,
					flow: "reflow",
					fitFallback: true,
					lines: [
						"Start with plants that bend in the wind. Group",
						"them where walls and hedges soften the gusts,",
						"then leave room for sea thrift to spread.",
					],
				},
			],
		},
	],
}

// The editable PDF uses Arial with a Helvetica reference page. Give the paper
// and its layer distinct names, and set the reference breaks for this face.
export const editableCoastalGarden: ArtworkDocument = {
	...coastalGarden,
	layers: coastalGarden.layers.map((layer) => ({
		...layer,
		items: layer.items.map((item): ArtworkItem => {
			if (item.kind === "pointText") return { ...item, font: "ArialMT" }
			if (item.kind === "areaText")
				return {
					...item,
					font: "ArialMT",
					firstBaseline: 12.17,
					lines: [
						"Start with plants that bend in the wind. Group them",
						"where walls and hedges soften the gusts, then leave",
						"room for sea thrift to spread.",
					],
				}
			if (item.name === "Paper") return { ...item, name: "Background" }
			return item
		}),
	})),
}

export function editableCoastalGardenPdf() {
	return serializePdf(compileIllustratorPdf(editableCoastalGarden))
}

export function coastalGardenPdf() {
	return serializePdf(
		compileArtworkPdf(coastalGarden, { fonts: { DejaVuSans: "Helvetica" } }),
	)
}

export function coastalGardenScript() {
	return serializeIllustratorScript(coastalGarden, {
		fallbackFonts: ["ArialMT", "MyriadPro-Regular", "Helvetica"],
	})
}

if (import.meta.main) {
	const directory = process.argv[2] ?? "."
	await writeFile(join(directory, "Coastal Garden.jsx"), coastalGardenScript())
	await writeFile(
		join(directory, "Coastal Garden - Editable.pdf"),
		editableCoastalGardenPdf(),
	)
	await writeFile(join(directory, "Coastal Garden.pdf"), coastalGardenPdf())
}
