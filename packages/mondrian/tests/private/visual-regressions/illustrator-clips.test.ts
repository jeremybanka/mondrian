// SPDX-License-Identifier: MPL-2.0
import { it, expect } from "vite-plus/test"
import { serializePdf } from "mondrian.pdf"
import {
	compileIllustratorPdfAsync,
	withIllustratorEditing,
} from "mondrian.pdf/illustrator"
import {
	roundedClips,
	compoundClips,
	rotatedClip,
} from "../../../examples/illustrator-vector-clips.ts"
import "./setup.ts"

it("clips full-bleed bands, winding holes and a rotated image with live text", async () => {
	for (const [name, doc] of [
		["rounded", await compileIllustratorPdfAsync(roundedClips())],
		["winding", await compileIllustratorPdfAsync(compoundClips())],
		["rotated", await withIllustratorEditing(rotatedClip())],
	] as const)
		await expect(serializePdf(doc)).toMatchPdfArtifact(name, {
			resolution: 216,
		})
})
