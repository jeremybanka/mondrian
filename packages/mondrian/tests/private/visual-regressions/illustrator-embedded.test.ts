// SPDX-License-Identifier: MPL-2.0
import { expect, it } from "vite-plus/test"
import {
	embeddedProof,
	regular,
	sourceSans,
} from "../../../examples/illustrator-embedded-fonts.ts"
import { rgb, serializePdf } from "mondrian.pdf"
import { compileIllustratorPdfAsync } from "mondrian.pdf/illustrator"
import "./setup.ts"

it("aligns tracked and untracked H and HHH at the same left, center and right guides", async () => {
	const items = (["left", "center", "right"] as const).flatMap((align, i) =>
		[0, 1].map((characterSpacing, j) => ({
			kind: "areaText" as const,
			at: [10 + 60 * i, 70 - j * 36] as const,
			width: 50,
			height: 30,
			firstBaseline: 11,
			font: regular,
			size: 10,
			characterSpacing,
			fill: rgb(0, 0, 0),
			align,
			flow: "fixed" as const,
			leading: 14,
			lines: ["H", "HHH"],
		})),
	)
	const doc = await compileIllustratorPdfAsync(
		{
			artboards: [{ name: "Tracking", width: 190, height: 90 }],
			layers: [{ name: "Text", items }],
		},
		await sourceSans(),
	)
	await expect(serializePdf(doc)).toMatchPdfArtifact("tracking", {
		resolution: 288,
	})
})

it("renders centered TrueType and CFF words and a hinted break across faces", async () => {
	const options = await sourceSans()
	for (const [name, mixed] of [
		["widths", false],
		["mixed", true],
	] as const) {
		const doc = await compileIllustratorPdfAsync(embeddedProof(mixed), options)
		await expect(serializePdf(doc)).toMatchPdfArtifact(name, {
			resolution: 288,
		})
	}
})
