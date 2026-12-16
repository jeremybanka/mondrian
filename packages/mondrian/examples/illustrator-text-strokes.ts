// SPDX-License-Identifier: MPL-2.0
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import {
	cmyk,
	createPdfDocument,
	rectangle,
	rgb,
	type PdfPaint,
	separation,
	serializePdf,
	spot,
} from "mondrian.pdf"
import { withIllustratorEditing } from "mondrian.pdf/illustrator"

const magenta = cmyk(0, 1, 0, 0)
const black = cmyk(0, 0, 0, 1)

function coast(paint: PdfPaint, cmykDocument = false) {
	const pdf = createPdfDocument({
		version: "1.5",
		...(cmykDocument ? { blendingSpace: "DeviceCMYK" as const } : {}),
	})
	const label = pdf.text({
		name: "Coast",
		text: "Coast",
		font: pdf.standardFont("Helvetica"),
		size: 18,
		at: [24, 60.12793],
		...paint,
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 240, 120),
			layers: [{ name: "Type", content: [label] }],
		}),
	)
	return pdf
}

export function strokeLabel(width: number, interior = true) {
	return coast({
		...(interior ? { fill: black } : {}),
		stroke: { color: magenta, width },
	})
}

export function characterInks() {
	const named = (rgbAlternate: boolean) =>
		spot(
			separation("Sea Glass", {
				type: "exponential",
				zero: rgbAlternate ? rgb(1, 1, 1) : cmyk(0, 0, 0, 0),
				full: rgbAlternate ? rgb(0, 170 / 255, 173 / 255) : cmyk(1, 0, 0.4, 0),
				exponent: 1,
			}),
			0.4,
		)
	const stroke = { color: named(false), width: 1 }
	const over = {
		strokeOverprint: true,
		fillOverprint: false,
		overprintMode: 1,
	} as const
	return [
		["M124-spot-stroke", coast({ fill: black, stroke })],
		[
			"M125-process-overprint",
			coast({
				fill: black,
				stroke: { color: magenta, width: 1 },
				paintState: over,
			}),
		],
		["M126-spot-overprint", coast({ fill: black, stroke, paintState: over })],
		["M127-spot-only", coast({ stroke })],
		[
			"M128-both-overprint",
			coast({
				fill: black,
				stroke,
				paintState: { ...over, fillOverprint: true },
			}),
		],
		["M129-rgb-fill", coast({ fill: named(true) }, true)],
		[
			"M130-rgb-stroke",
			coast({ fill: black, stroke: { color: named(true), width: 1 } }, true),
		],
	] as const
}

export function strokeRuns() {
	const pdf = createPdfDocument({ version: "1.5" })
	const font = pdf.standardFont("Helvetica")
	const label = pdf.text((t) =>
		t
			.font(font, 32)
			.moveText(20, 48)
			.strokeColor(magenta)
			.renderingMode(1)
			.lineWidth(0.5)
			.show("Sea ")
			.lineWidth(2)
			.show("Sun ")
			.lineWidth(1)
			.show("Sand"),
	)
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 280, 120),
			layers: [{ name: "Type", content: [label] }],
		}),
	)
	return pdf
}

// These two ordinary PDFs differ only in the exponent of the Separation
// tint function. The named plate must keep the same three ink amounts.
export function tintSteps(exponent: number) {
	const pdf = createPdfDocument({ version: "1.5" })
	const ink = separation("Sea Glass", {
		type: "exponential",
		zero: cmyk(0, 0, 0, 0),
		full: cmyk(1, 0, 0.4, 0),
		exponent,
	})
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 300, 100),
			content: [0.4, 0.8, 1].map((tint, i) =>
				pdf.rectangle({
					at: [10 + i * 100, 10],
					width: 80,
					height: 80,
					fill: spot(ink, tint),
				}),
			),
		}),
	)
	return pdf
}

if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	for (const [name, source] of [
		["M118-process-stroke", strokeLabel(1)],
		["M119-stroke-only", strokeLabel(1, false)],
		["M120-two-point", strokeLabel(2, false)],
		["M121-stroke-runs", strokeRuns()],
		...characterInks(),
	] as const)
		await writeFile(
			join(dir, name + ".pdf"),
			serializePdf(await withIllustratorEditing(source)),
		)
	await writeFile(join(dir, "M122-linear-public.pdf"), tintSteps(1).serialize())
	await writeFile(
		join(dir, "M123-quadratic-public.pdf"),
		tintSteps(2).serialize(),
	)
}
