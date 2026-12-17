// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { createPdfDocument, rectangle, rgb, serializePdf } from "mondrian.pdf"
import {
	compileIllustratorPdfAsync,
	withIllustratorEditing,
	type ArtworkDocument,
	type ArtworkItem,
} from "mondrian.pdf/illustrator"

const black = rgb(0, 0, 0)
const type = { font: "Helvetica", size: 12, fill: black } as const
const box = {
	width: 60,
	height: 44,
	firstBaseline: 14,
	flow: "reflow",
} as const
const frame = {
	kind: "areaText",
	...type,
	...box,
	at: [20, 70],
	leading: 16,
} as const

export function paragraphs(...items: ArtworkItem[]): ArtworkDocument {
	return {
		artboards: [{ name: "Example", width: 200, height: 100 }],
		layers: [{ name: "Text", items }],
	}
}

export function alignmentProof(): ArtworkDocument {
	const items = (["left", "center", "right"] as const).map((align, i) => ({
		...frame,
		name: align,
		align,
		at: [10 + 62 * i, 70] as const,
		width: 56,
		lines: ["Coastal", "light"],
	}))
	return {
		...paragraphs(),
		layers: [
			{
				name: "Frames",
				items: items.map(({ at, width, height, firstBaseline }) => ({
					kind: "rectangle",
					at: [at[0], at[1] + firstBaseline - height],
					width,
					height,
					stroke: { color: rgb(0.58, 0.72, 0.78), width: 0.5 },
				})),
			},
			{ name: "Text", items },
		],
	}
}

export function breakProof() {
	return paragraphs(
		{ ...frame, name: "Plain", align: "center", lines: ["well-known"] },
		{
			...frame,
			name: "Break",
			at: [120, 70],
			align: "center",
			lines: ["well-\u200bknown"],
		},
	)
}

export function narrowProof() {
	const pdf = createPdfDocument()
	const text = pdf.text({
		...type,
		font: pdf.standardFont(type.font),
		name: "Narrow",
		at: frame.at,
		frame: { ...box, width: 44, align: "center" },
		leading: 16,
		lines: ["well-\u200b", "known"],
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 200, 100),
			layers: [{ name: "Text", content: [text] }],
		}),
	)
	return pdf
}

export function runProof() {
	return paragraphs({
		...frame,
		name: "Runs",
		align: "center",
		width: 80,
		lines: ["well-\u200bknown"],
		runs: [
			{ ...type, length: 6 },
			{ ...type, font: "Helvetica-Bold", fill: rgb(0, 0.48, 0.52), length: 5 },
		],
	})
}

if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	for (const [name, doc] of [
		["M173-alignment", await compileIllustratorPdfAsync(alignmentProof())],
		["M174-break", await compileIllustratorPdfAsync(breakProof())],
		["M175-narrow", await withIllustratorEditing(narrowProof())],
		["M176-runs", await compileIllustratorPdfAsync(runProof())],
	] as const)
		await writeFile(join(dir, name + ".pdf"), serializePdf(doc))
}
