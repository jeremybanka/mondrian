// SPDX-License-Identifier: MPL-2.0
import { editableCoastalGarden } from "./coastal-garden.ts"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import {
	cmyk,
	gray,
	separation,
	spot,
	createPdfDocument,
	rectangle,
	rgb,
	serializePdf,
} from "mondrian.pdf"
import {
	compileIllustratorPdf,
	artworkFromPdf,
	withIllustratorEditing,
} from "mondrian.pdf/illustrator"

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

export function typeProof() {
	const pdf = createPdfDocument()
	const sans = pdf.standardFont("Helvetica")
	const bold = pdf.standardFont("Helvetica-Bold")
	const serif = pdf.standardFont("Times-Italic")
	const mono = pdf.standardFont("Courier")
	const ink = rgb(0.03, 0.28, 0.34)
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 360, 218),
			layers: [
				{
					name: "Type",
					content: [
						pdf.text((t) =>
							t
								.font(bold, 24)
								.fillColor(ink)
								.moveText(22, 174)
								.show("Coastal ")
								.font(serif, 24)
								.rgbFill(0.75, 0.25, 0.1)
								.show("garden"),
						),
						pdf.text({
							name: "Fixed",
							font: sans,
							size: 15,
							fill: ink,
							at: [22, 136],
							lines: ["Salt and sun", "Wind and rain"],
							leading: 21,
							frame: {
								flow: "fixed",
								firstBaseline: 16,
								width: 240,
								height: 55,
							},
						}),
						pdf.text((t) =>
							t
								.font(mono, 16)
								.fillColor(ink)
								.moveText(22, 76)
								.characterSpacing(0.8)
								.wordSpacing(1.6)
								.horizontalScale(110)
								.show("LOW TIDE")
								.rise(6)
								.font(sans, 10)
								.characterSpacing(0)
								.show(" 2"),
						),
						pdf.text((t) =>
							t
								.font(bold, 24)
								.rise(0)
								.wordSpacing(0)
								.horizontalScale(100)
								.renderingMode(1)
								.strokeColor(ink)
								.moveText(22, 26)
								.show("DUNES"),
						),
						pdf.text((t) =>
							t
								.font(sans, 16)
								.fillColor(ink)
								.setTextMatrix(0, 1, -1, 0, 323, 30)
								.show("North shore"),
						),
					],
				},
			],
		}),
	)
	return pdf
}

export function boardsProof() {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Helvetica")
	const page = (
		w: number,
		h: number,
		label: string,
		fill: ReturnType<typeof rgb>,
	) =>
		pdf.page({
			mediaBox: rectangle(0, 0, w, h),
			layers: [
				{
					name: "Art",
					content: [
						pdf.rectangle({
							name: "Mark",
							at: [10, h - 30],
							width: 30,
							height: 20,
							fill,
						}),
						pdf.text({
							name: "Label",
							at: [10, 16],
							text: label,
							size: 14,
							font,
							fill,
						}),
					],
				},
			],
		})
	pdf.setPages(
		pdf.pages(
			page(240, 160, "West", rgb(1, 0, 0)),
			pdf.pages(page(180, 120, "East", rgb(0, 0, 1))),
		),
	)
	return pdf
}
export function inkProof() {
	const pdf = createPdfDocument()
	const ink = separation("Sea Glass", {
		type: "exponential",
		zero: cmyk(0, 0, 0, 0),
		full: cmyk(1, 0, 0.4, 0),
		exponent: 1,
	})
	const black = cmyk(0, 0, 0, 1)
	const boxes = [cmyk(0, 0.8, 0.9, 0), spot(ink, 0.4), gray(0.5)].map(
		(fill, i) =>
			pdf.rectangle({
				at: [18 + i * 90, 50],
				width: 80,
				height: 64,
				fill,
				stroke: { color: black, width: 2 },
				paintState: {
					overprintMode: 1,
					fillOverprint: false,
					strokeOverprint: true,
				},
			}),
	)
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 296, 134),
			layers: [
				{
					name: "Inks",
					content: [
						...boxes,
						pdf.text({
							font: pdf.standardFont("Helvetica"),
							size: 14,
							at: [18, 20],
							text: "Process       Sea Glass       Gray",
							fill: black,
						}),
					],
				},
			],
		}),
	)
	return pdf
}
if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	await writeFile(
		join(dir, "M91-inks.pdf"),
		serializePdf(await withIllustratorEditing(inkProof())),
	)
	await writeFile(
		join(dir, "M90-boards.pdf"),
		serializePdf(await withIllustratorEditing(boardsProof())),
	)
	await writeFile(
		join(dir, "M89-baseline.pdf"),
		serializePdf(compileIllustratorPdf(editableCoastalGarden)),
	)
	await writeFile(
		join(dir, "M88-type.pdf"),
		serializePdf(await withIllustratorEditing(typeProof())),
	)
	await writeFile(join(dir, "M87-groups.pdf"), serializePdf(groupedProof()))
}
