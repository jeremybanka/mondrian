// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { createPdfDocument, rectangle, rgb, serializePdf } from "mondrian.pdf"
import { compileIllustratorPdf, artworkFromPdf } from "mondrian.pdf/illustrator"

export function groupedProof() {
	const pdf = createPdfDocument()
	const mark = (x: number, y: number, fill: ReturnType<typeof rgb>) =>
		pdf.rectangle({ name: "Tile_1", at: [x, y], width: 48, height: 48, fill })
	const teal = rgb(0.03, 0.35, 0.37)
	const gold = rgb(0.99, 0.65, 0.15)
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 240, 152),
			layers: [
				{
					name: "Paper",
					content: [
						pdf.rectangle({
							name: "Ground",
							at: [0, 0],
							width: 240,
							height: 152,
							fill: rgb(0.94, 0.96, 0.92),
						}),
					],
				},
				{
					name: "Tiles",
					content: [
						pdf.group({
							name: "Pair + label",
							content: [
								pdf.group({
									name: "2 tiles",
									content: [mark(26, 69, teal), mark(84, 69, gold)],
								}),
								pdf.text({
									name: "Caption",
									font: pdf.standardFont("Helvetica"),
									at: [26, 33],
									size: 16,
									text: "Tidal garden",
									fill: teal,
								}),
							],
						}),
					],
				},
				{ name: "Extra", visible: false, content: [mark(142, 69, teal)] },
			],
		}),
	)
	const art = artworkFromPdf(pdf)
	return compileIllustratorPdf({
		...art,
		layers: art.layers.map((layer) => ({
			...layer,
			locked: layer.name === "Paper",
		})),
	})
}

if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	await writeFile(join(dir, "M87-groups.pdf"), serializePdf(groupedProof()))
}
