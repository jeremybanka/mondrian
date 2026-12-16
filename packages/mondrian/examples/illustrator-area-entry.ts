// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { createPdfDocument, rectangle, cmyk, serializePdf } from "mondrian.pdf"
import {
	withIllustratorEditing,
	compileIllustratorPdf,
} from "mondrian.pdf/illustrator"
import { inkParagraph, inkFrame } from "./illustrator-text-ink.ts"
import { editableCoastalGarden } from "./coastal-garden.ts"
import { typeProof } from "./illustrator-coverage.ts"

export function blackParagraph() {
	const pdf = createPdfDocument({ version: "1.5" })
	const font = pdf.standardFont("Helvetica")
	const text = pdf.text((t) =>
		t
			.font(font, 18)
			.leading(24)
			.moveText(24, 84)
			.fillColor(cmyk(0, 0, 0, 1))
			.show("Black Glass Deep")
			.nextLine()
			.show("Over Plain Glass"),
	)
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 340, 120),
			layers: [{ name: "Type", content: [text] }],
		}),
	)
	return pdf
}

if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	const options = { areaText: () => inkFrame }
	for (const [name, doc] of [
		["M160-black", await withIllustratorEditing(blackParagraph(), options)],
		["M161-mixed", await withIllustratorEditing(inkParagraph(), options)],
		["M162-garden", compileIllustratorPdf(editableCoastalGarden)],
		["M163-fixed", await withIllustratorEditing(typeProof())],
	] as const)
		await writeFile(join(dir, name + ".pdf"), serializePdf(doc))
}
