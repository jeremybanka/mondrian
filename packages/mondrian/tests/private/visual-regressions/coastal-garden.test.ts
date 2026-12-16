import { expect, it } from "vite-plus/test"
import {
	coastalGardenPdf,
	editableCoastalGardenPdf,
} from "../../../examples/coastal-garden.ts"
import { visualArtifactOptions } from "./setup.ts"

it("renders the layered Coastal Garden artwork", async () => {
	await expect(coastalGardenPdf()).toMatchPdfArtifact(
		"coastal-garden",
		visualArtifactOptions,
	)
})

it("renders the public page of the editable Illustrator PDF", async () => {
	await expect(editableCoastalGardenPdf()).toMatchPdfArtifact(
		"coastal-garden-editable",
		visualArtifactOptions,
	)
})
