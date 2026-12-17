// SPDX-License-Identifier: MPL-2.0
import { expect, it } from "vite-plus/test"
import {
	embeddedProof,
	sourceSans,
} from "../../../examples/illustrator-embedded-fonts.ts"
import { serializePdf } from "mondrian.pdf"
import { compileIllustratorPdfAsync } from "mondrian.pdf/illustrator"
import "./setup.ts"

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
