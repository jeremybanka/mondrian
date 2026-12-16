// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { cmyk, createPdfDocument, rectangle, serializePdf } from "mondrian.pdf"
import { withIllustratorEditing } from "mondrian.pdf/illustrator"

export function strokeTransform(kind: "rotation" | "scale" | "width" | "caps") {
	const pdf = createPdfDocument({ version: "1.5" })
	const font = pdf.standardFont("Helvetica")
	const stroke = cmyk(0, 1, 0, 0)
	const fill = cmyk(0, 0, 0, 1)
	function label(x: number, y: number, size = 32, a = 1, b = 0, width = 100) {
		return pdf.text((t) =>
			t
				.font(font, size)
				.fillColor(fill)
				.strokeColor(stroke)
				.lineWidth(1)
				.renderingMode(2)
				.horizontalScale(width)
				.setTextMatrix(a, b, -b, a, x, y)
				.show("Coast"),
		)
	}
	const content = {
		rotation: () => [label(55, 32, 24, 0, 1), label(110, 32, 24, 0.8, 0.6)],
		scale: () => [
			label(24, 132),
			label(24, 80, 16, 2),
			pdf.transform({ scale: 2 }, [label(12, 14, 16)]),
		],
		width: () => [
			label(24, 132, 32, 1, 0, 75),
			label(24, 80),
			label(24, 28, 32, 1, 0, 125),
		],
		caps: () => [
			pdf.text((t) =>
				t
					.font(font, 32)
					.moveText(16, 78)
					.strokeColor(stroke)
					.lineWidth(1)
					.renderingMode(1)
					.lineCap("round")
					.show("Sea ")
					.lineCap("square")
					.show("Sun ")
					.lineCap("butt")
					.show("Sand"),
			),
		],
	}[kind]()
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 250, 180),
			layers: [{ name: "Type", content }],
		}),
	)
	return pdf
}

export const strokeTransforms = [
	["M134-rotated", "rotation"],
	["M135-scales", "scale"],
	["M136-widths", "width"],
	["M137-caps", "caps"],
] as const

if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	for (const [name, kind] of strokeTransforms)
		await writeFile(
			join(dir, name + ".pdf"),
			serializePdf(await withIllustratorEditing(strokeTransform(kind))),
		)
}
