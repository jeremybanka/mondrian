// SPDX-License-Identifier: MPL-2.0
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { rgb, serializePdf } from "mondrian.pdf"
import {
	loadIllustratorFont,
	compileIllustratorPdfAsync,
	type ArtworkDocument,
} from "mondrian.pdf/illustrator"

export const regular = "SourceSans3-Regular",
	bold = "SourceSans3-Bold"
export function fontBytes(file: string) {
	return readFile(
		new URL("../tests/public/fixtures/source-sans/" + file, import.meta.url),
	)
}

export async function sourceSans() {
	const ttf = await loadIllustratorFont(await fontBytes(regular + ".ttf"))
	const cff = await loadIllustratorFont(await fontBytes(bold + ".otf"))
	return { fonts: { [ttf.postscriptName]: ttf, [cff.postscriptName]: cff } }
}

const type = { font: regular, size: 12, fill: rgb(0, 0, 0) }
const frame = {
	...type,
	kind: "areaText",
	height: 44,
	firstBaseline: 14,
	flow: "reflow",
	leading: 16,
	align: "center",
} as const
export function embeddedProof(mixed = false): ArtworkDocument {
	const frames = mixed
		? [
				{
					...frame,
					name: "Mixed",
					at: [70, 70] as const,
					width: 44,
					lines: ["well-\u200b", "known"],
					runs: [
						{ ...type, length: 6 },
						{ ...type, font: bold, fill: rgb(0, 0.48, 0.52), length: 5 },
					],
				},
			]
		: [
				{
					...frame,
					name: "TrueType",
					at: [16, 70] as const,
					width: 60,
					lines: ["Wide words"],
				},
				{
					...frame,
					name: "CFF",
					at: [108, 70] as const,
					width: 63,
					font: bold,
					lines: ["Wide words"],
				},
			]
	return {
		artboards: [{ name: "Embedded", width: 184, height: 100 }],
		layers: [
			{
				name: "Guides",
				items: frames.map(({ at, width, height, firstBaseline }) => ({
					kind: "rectangle",
					at: [at[0], at[1] + firstBaseline - height],
					width,
					height,
					stroke: { color: rgb(0.58, 0.72, 0.78), width: 0.5 },
				})),
			},
			{ name: "Text", items: frames },
		],
	}
}

if (import.meta.main) {
	const options = await sourceSans()
	for (const [file, mixed] of [
		["M177-widths", false],
		["M178-mixed", true],
	] as const) {
		const doc = await compileIllustratorPdfAsync(embeddedProof(mixed), options)
		await writeFile(
			join(process.argv[2] ?? ".", file + ".pdf"),
			serializePdf(doc),
		)
	}
}
