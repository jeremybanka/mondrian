// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import {
	createPdfDocument,
	rectangle,
	rgb,
	serializePdf,
	type PdfPathGeometry,
} from "mondrian.pdf"
import {
	compileIllustratorPdfAsync,
	serializeIllustratorScript,
	withIllustratorEditing,
	type ArtworkDocument,
	type ArtworkItem,
} from "mondrian.pdf/illustrator"
import { colorBarsJpeg } from "../tests/private/fixtures.ts"

const paper = rgb(1, 0.91, 0.72),
	ink = rgb(0.01, 0.31, 0.34),
	coral = rgb(0.87, 0.24, 0.13)

// 120 × 80 pt with 12 pt quarter-circle corners. The last corner is
// the closing segment, from the last outgoing to the first incoming handle.
function rounded(x: number, y: number): PdfPathGeometry {
	const k = (12 * 4 * (Math.SQRT2 - 1)) / 3
	return {
		closed: true,
		points: [
			{ at: [x + 12, y], incoming: [x + 12 - k, y] },
			{ at: [x + 108, y], outgoing: [x + 108 + k, y] },
			{ at: [x + 120, y + 12], incoming: [x + 120, y + 12 - k] },
			{ at: [x + 120, y + 68], outgoing: [x + 120, y + 68 + k] },
			{ at: [x + 108, y + 80], incoming: [x + 108 + k, y + 80] },
			{ at: [x + 12, y + 80], outgoing: [x + 12 - k, y + 80] },
			{ at: [x, y + 68], incoming: [x, y + 68 + k] },
			{ at: [x, y + 12], outgoing: [x, y + 12 - k] },
		],
	}
}

function sheet(width: number, items: ArtworkItem[]): ArtworkDocument {
	return {
		artboards: [{ name: "Masks", width, height: 120 }],
		layers: [
			{
				name: "Ground",
				items: [
					{ kind: "rectangle", at: [0, 0], width, height: 120, fill: paper },
				],
			},
			{ name: "Masks", items },
		],
	}
}
export function roundedClips() {
	return sheet(
		300,
		[20, 160].map((x, i) => {
			const outline = rounded(x, 20)
			return {
				kind: "group",
				name: i ? "Vertical" : "Horizontal",
				clip: outline,
				items: [
					{ kind: "path", name: "Tile", ...outline, fill: ink },
					{
						kind: "rectangle",
						name: "Band",
						at: [x, i ? 20 : 80],
						width: i ? 20 : 120,
						height: i ? 80 : 20,
						fill: coral,
					},
				],
			}
		}),
	)
}

export function compoundClips() {
	return sheet(
		440,
		[20, 160, 300].map((x, i) => {
			const points = [
				{ at: [x + 40, 40] as const },
				{ at: [x + 80, 40] as const },
				{ at: [x + 80, 80] as const },
				{ at: [x + 40, 80] as const },
			]
			return {
				kind: "group",
				name: ["Even odd", "Nonzero", "Reversed"][i]!,
				clip: {
					...rounded(x, 20),
					fillRule: i === 0 ? "evenodd" : "nonzero",
					subpaths: [
						{ closed: true, points: i === 2 ? points.reverse() : points },
					],
				},
				items: [
					{
						kind: "rectangle",
						name: "Panel",
						at: [x - 6, 14],
						width: 132,
						height: 92,
						fill: ink,
					},
					{
						kind: "rectangle",
						name: "Stripe",
						at: [x - 6, 54],
						width: 132,
						height: 12,
						fill: coral,
					},
				],
			}
		}),
	)
}

export function rotatedClip() {
	const pdf = createPdfDocument()
	const tile = pdf.group({
		name: "Postcard",
		clip: rounded(0, 0),
		content: [
			pdf.placeImage({
				image: pdf.jpeg(colorBarsJpeg()),
				at: [-12, -8],
				width: 144,
				height: 96,
			}),
			pdf.rectangle({
				name: "Ribbon",
				at: [-10, 0],
				width: 140,
				height: 26,
				fill: ink,
			}),
			pdf.text({
				name: "Title",
				font: pdf.standardFont("Helvetica"),
				size: 14,
				fill: paper,
				at: [12, 8],
				text: "Sea glass",
			}),
		],
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 200, 160),
			layers: [
				{
					name: "Card",
					content: [
						pdf.rectangle({ at: [0, 0], width: 200, height: 160, fill: paper }),
						pdf.transform({ rotate: 18, translate: [55, 23] }, [tile]),
					],
				},
			],
		}),
	)
	return pdf
}

if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	for (const [name, scriptName, art] of [
		["M179-rounded", "M179-rounded", roundedClips()],
		["M180-winding", "M182-compound", compoundClips()],
	] as const) {
		await writeFile(
			join(dir, name + ".pdf"),
			serializePdf(await compileIllustratorPdfAsync(art)),
		)
		await writeFile(
			join(dir, scriptName + ".jsx"),
			serializeIllustratorScript(art),
		)
	}
	await writeFile(
		join(dir, "M181-rotated.pdf"),
		serializePdf(await withIllustratorEditing(rotatedClip())),
	)
}
