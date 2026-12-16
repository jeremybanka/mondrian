import { expect, it } from "vite-plus/test"
import { coastalGardenPdf } from "../../../examples/coastal-garden.ts"
import { visualArtifactOptions } from "./setup.ts"

it("renders the layered Coastal Garden artwork", async () => {
	await expect(coastalGardenPdf()).toMatchPdfArtifact(
		"coastal-garden",
		visualArtifactOptions,
	)
})
