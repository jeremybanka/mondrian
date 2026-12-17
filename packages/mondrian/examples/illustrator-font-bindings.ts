// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { rgb, serializePdf } from "mondrian.pdf"
import {
	compileIllustratorPdfAsync,
	type ArtworkDocument,
} from "mondrian.pdf/illustrator"

const style = { font: "DejaVuSans", size: 18, fill: rgb(0.02, 0.36, 0.36) }
export const fontProof: ArtworkDocument = {
	artboards: [{ name: "Harbor", width: 410, height: 210 }],
	layers: [
		{
			name: "Type",
			items: [
				{
					kind: "pointText",
					name: "Heading",
					at: [28, 154],
					text: "Harbor light",
					...style,
					size: 34,
				},
				{
					kind: "pointText",
					name: "Mixed",
					at: [28, 114],
					text: "Sea and sky",
					...style,
					runs: [
						{ ...style, length: 4 },
						{
							...style,
							length: 4,
							font: "Arial-BoldMT",
							fill: rgb(0.69, 0.27, 0.09),
						},
						{ ...style, length: 3 },
					],
				},
				{
					kind: "areaText",
					name: "Breeze",
					at: [28, 72],
					...style,
					fill: rgb(0.12, 0.18, 0.23),
					size: 16,
					width: 196,
					height: 62,
					firstBaseline: 16,
					leading: 22,
					flow: "reflow",
					lines: ["A soft breeze moves", "across the water."],
				},
			],
		},
	],
}

if (import.meta.main) {
	for (const [name, face] of [
		["M164-courier", "Courier"],
		["M165-times", "Times-Roman"],
	] as const) {
		const doc = await compileIllustratorPdfAsync(fontProof, {
			fonts: { DejaVuSans: face },
		})
		await writeFile(
			join(process.argv[2] ?? ".", name + ".pdf"),
			serializePdf(doc),
		)
	}
}
