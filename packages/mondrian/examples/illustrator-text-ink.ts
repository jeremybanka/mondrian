// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import {
	createPdfDocument,
	cmyk,
	rectangle,
	separation,
	spot,
	serializePdf,
} from "mondrian.pdf"
import { withIllustratorEditing } from "mondrian.pdf/illustrator"

const black = cmyk(0, 0, 0, 1)
const seaGlass = separation("Sea Glass", {
	type: "exponential",
	zero: cmyk(0, 0, 0, 0),
	full: cmyk(1, 0, 0.4, 0),
	exponent: 1,
})
const state = (fillOverprint: boolean) => ({
	fillOverprint,
	strokeOverprint: false,
	overprintMode: 1 as const,
})

export function inkLabel(named: boolean, overprint: boolean) {
	const pdf = createPdfDocument({ version: "1.5" })
	const coast = pdf.text({
		name: "Coast",
		at: [24, 60.12793],
		text: "Coast",
		font: pdf.standardFont("Helvetica"),
		size: 18,
		fill: named ? spot(seaGlass, 0.4) : black,
		paintState: state(overprint),
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 240, 120),
			layers: [{ name: "Type", content: [coast] }],
		}),
	)
	return pdf
}

export const inkFrame = {
	width: 185,
	height: 65,
	firstBaseline: 18,
	flow: "reflow" as const,
}
export function inkParagraph() {
	const pdf = createPdfDocument({ version: "1.5" })
	const font = pdf.standardFont("Helvetica")
	const paragraph = pdf.text((t) =>
		t
			.font(font, 18)
			.leading(24)
			.moveText(24, 84)
			.fillColor(black)
			.show("Black ")
			.spotFill(seaGlass, 0.4)
			.show("Glass ")
			.spotFill(seaGlass, 0.8)
			.show("Deep")
			.nextLine()
			.fillColor(black)
			.paintState(state(true))
			.show("Over ")
			.paintState(state(false))
			.show("Plain ")
			.spotFill(seaGlass, 0.4)
			.show("Glass"),
	)
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 340, 120),
			layers: [{ name: "Type", content: [paragraph] }],
		}),
	)
	return pdf
}

if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	for (const [name, named, overprint] of [
		["M110-black", false, false],
		["M111-spot", true, false],
		["M112-overprint", false, true],
		["M113-spot-overprint", true, true],
	] as const) {
		const file = await withIllustratorEditing(inkLabel(named, overprint))
		await writeFile(join(dir, name + ".pdf"), serializePdf(file))
	}
	const story = await withIllustratorEditing(inkParagraph(), {
		areaText: () => inkFrame,
	})
	await writeFile(join(dir, "M161-mixed.pdf"), serializePdf(story))
}
