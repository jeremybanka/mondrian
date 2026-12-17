// SPDX-License-Identifier: MPL-2.0
import { expect, it } from "vite-plus/test"
import {
	alignmentProof,
	breakProof,
	narrowProof,
	runProof,
} from "../../../examples/illustrator-paragraphs.ts"
import { serializePdf } from "../../../src/index.ts"
import {
	compileIllustratorPdf,
	withIllustratorEditing,
} from "../../../src/illustrator.ts"
import "./setup.ts"

it("renders left, center and right reference lines, matching unbroken words, a centered break and styled suffix", async () => {
	for (const [name, doc] of [
		["alignment", compileIllustratorPdf(alignmentProof())],
		["break", compileIllustratorPdf(breakProof())],
		["narrow", await withIllustratorEditing(narrowProof())],
		["runs", compileIllustratorPdf(runProof())],
	] as const)
		await expect(serializePdf(doc)).toMatchPdfArtifact(name, {
			resolution: 288,
		})
})
