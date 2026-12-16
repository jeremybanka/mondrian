// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import {
	createPdfDocument,
	parsePdf,
	rectangle,
	serializePdf,
} from "mondrian.pdf"
import {
	artworkFromPdf,
	compileArtworkPdf,
	compileIllustratorPdf,
	serializeIllustratorScript,
} from "mondrian.pdf/illustrator"
import { editableCoastalGarden } from "./coastal-garden.ts"

// Supply the original paragraph geometry, which isn't recorded in the PDF.
// The other text objects are individual point labels.
export function gardenFromPdf() {
	const source = compileArtworkPdf(editableCoastalGarden, {
		fonts: { ArialMT: "Helvetica" },
	})
	return artworkFromPdf(parsePdf(serializePdf(source)), {
		areaText: ({ lines }) =>
			lines.length > 1
				? { width: 422, height: 112, firstBaseline: 12.17, flow: "reflow" }
				: null,
	})
}

// The two shapes have the same winding. Only the even-odd fill has a hole.
export function compoundProof() {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Helvetica")
	const content = pdf.graphics((g) => {
		g.rgbFill(0.93, 0.53, 0.13).rectangle(0, 0, 360, 194).fill()
		g.rgbFill(0.04, 0.32, 0.31).rgbStroke(0.02, 0.15, 0.16).lineWidth(2)
		for (const [index, rule] of (["nonzero", "evenodd"] as const).entries()) {
			const x = 24 + 168 * index
			g.rectangle(x, 54, 144, 116)
				.rectangle(x + 31, 80, 82, 64)
				.fillAndStroke(rule)
		}
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 360, 194),
			layers: [
				{ name: "Shapes", content: [content] },
				{
					name: "Labels",
					content: ["Nonzero", "Even-odd"].map((label, i) =>
						pdf.text((t) =>
							t
								.font(font, 16)
								.moveText(24 + 168 * i, 23)
								.show(label),
						),
					),
				},
			],
		}),
	)
	return pdf
}

if (import.meta.main) {
	const directory = process.argv[2] ?? "."
	for (const [name, artwork] of [
		["M82-bridged-garden", gardenFromPdf()],
		["M83-compound", artworkFromPdf(compoundProof())],
	] as const) {
		await writeFile(
			join(directory, name + ".pdf"),
			serializePdf(compileIllustratorPdf(artwork)),
		)
		await writeFile(
			join(directory, name + ".jsx"),
			serializeIllustratorScript(artwork),
		)
	}
}
