import { expect, it } from "vite-plus/test"
import {
	augmentedGarden,
	compoundProof,
	gardenFromPdf,
} from "../../../examples/illustrator-from-pdf.ts"
import { editableCoastalGardenPdf } from "../../../examples/coastal-garden.ts"
import { serializePdf } from "../../../src/index.ts"
import {
	artworkFromPdf,
	compileIllustratorPdf,
	withIllustratorEditing,
} from "../../../src/illustrator.ts"
import { renderPdf } from "../../../src/testing.ts"
import {
	inkFrame,
	inkLabel,
	inkParagraph,
} from "../../../examples/illustrator-text-ink.ts"
import {
	characterInks,
	strokeLabel,
	strokeRuns,
	tintSteps,
} from "../../../examples/illustrator-text-strokes.ts"
import {
	strokeTransform,
	strokeTransforms,
} from "../../../examples/illustrator-text-transforms.ts"
import {
	fixtureProfile,
	inkSwatches,
	preparedRaster,
	rgbPixel,
} from "../../../examples/illustrator-profiles.ts"
import { fontProof } from "../../../examples/illustrator-font-bindings.ts"
import { visualArtifactOptions } from "./setup.ts"

it("preserves the reviewed Coastal Garden page through public PDF operators alone", async () => {
	const art = gardenFromPdf()
	expect(art.layers.map((l) => l.name)).toEqual([
		"Paper",
		"Illustration",
		"Typography",
	])
	expect(art.layers[2]!.items.map((i) => i.kind)).toEqual([
		"pointText",
		"pointText",
		"pointText",
		"pointText",
		"areaText",
	])
	const baseline = await renderPdf(
		editableCoastalGardenPdf(),
		visualArtifactOptions,
	)
	const augmented = await renderPdf(
		serializePdf(await augmentedGarden()),
		visualArtifactOptions,
	)
	expect(
		Buffer.from(augmented.pages[0]!.pixels).equals(
			Buffer.from(baseline.pages[0]!.pixels),
		),
	).toBe(true)
	const result = await renderPdf(
		serializePdf(compileIllustratorPdf(art)),
		visualArtifactOptions,
	)
	expect(
		Buffer.from(result.pages[0]!.pixels).equals(
			Buffer.from(baseline.pages[0]!.pixels),
		),
	).toBe(true)
})

it("keeps the inner contour painted only under nonzero winding", async () => {
	const source = compoundProof()
	const output = serializePdf(compileIllustratorPdf(artworkFromPdf(source)))
	await expect(output).toMatchPdfArtifact(
		"illustrator-compound",
		visualArtifactOptions,
	)
	const before = await renderPdf(source.serialize(), visualArtifactOptions)
	const augmented = await renderPdf(
		serializePdf(await withIllustratorEditing(source)),
		visualArtifactOptions,
	)
	expect(
		Buffer.from(augmented.pages[0]!.pixels).equals(
			Buffer.from(before.pages[0]!.pixels),
		),
	).toBe(true)
	const after = await renderPdf(output, visualArtifactOptions)
	expect(
		Buffer.from(after.pages[0]!.pixels).equals(
			Buffer.from(before.pages[0]!.pixels),
		),
	).toBe(true)
})

it("renders two visible tiles and a caption with the third tile hidden", async () => {
	const { groupedProof } =
		await import("../../../examples/illustrator-coverage.ts")
	await expect(serializePdf(groupedProof())).toMatchPdfArtifact(
		"illustrator-groups",
		visualArtifactOptions,
	)
})

it("keeps the public type specimen with mixed runs, two paragraphs and rotated type", async () => {
	const { typeProof } =
		await import("../../../examples/illustrator-coverage.ts")
	const pdf = typeProof()
	await expect(
		serializePdf(await withIllustratorEditing(pdf)),
	).toMatchPdfArtifact("illustrator-type", visualArtifactOptions)
})

it("keeps each page in its own local coordinates", async () => {
	const { boardsProof } =
		await import("../../../examples/illustrator-coverage.ts")
	await expect(
		serializePdf(await withIllustratorEditing(boardsProof())),
	).toMatchPdfArtifact("illustrator-boards", visualArtifactOptions)
})

it("renders separate process, named tint and gray swatches", async () => {
	const { inkProof } = await import("../../../examples/illustrator-coverage.ts")
	await expect(
		serializePdf(await withIllustratorEditing(inkProof())),
	).toMatchPdfArtifact("illustrator-inks", visualArtifactOptions)
})

it("embeds an upright and rotated JPEG and an independent alpha proof", async () => {
	const { rasterProof, alphaProof } =
		await import("../../../examples/illustrator-coverage.ts")
	for (const [name, build] of [
		["raster", rasterProof],
		["alpha", alphaProof],
	] as const)
		await expect(
			serializePdf(await withIllustratorEditing(build())),
		).toMatchPdfArtifact("illustrator-" + name, visualArtifactOptions)
})

it("keeps an axis-aligned and rotated Form mask around the original bands", async () => {
	const { clippedProof } =
		await import("../../../examples/illustrator-coverage.ts")
	const pdf = clippedProof()
	const native = serializePdf(await withIllustratorEditing(pdf))
	await expect(native).toMatchPdfArtifact(
		"illustrator-clips",
		visualArtifactOptions,
	)
	const before = await renderPdf(native, visualArtifactOptions)
	const after = await renderPdf(
		serializePdf(compileIllustratorPdf(artworkFromPdf(pdf))),
		visualArtifactOptions,
	)
	expect(
		Buffer.from(before.pages[0]!.pixels).equals(
			Buffer.from(after.pages[0]!.pixels),
		),
	).toBe(true)
})

it("reviews the public text inks and mixed paragraph without changing the page during augmentation", async () => {
	for (const [name, source] of [
		["text-black", inkLabel(false, false)],
		["text-spot", inkLabel(true, false)],
		["text-runs", inkParagraph()],
	] as const) {
		const options = name === "text-runs" ? { areaText: () => inkFrame } : {}
		const file = serializePdf(await withIllustratorEditing(source, options))
		await expect(file).toMatchPdfArtifact(
			"illustrator-" + name,
			visualArtifactOptions,
		)
		const before = await renderPdf(source.serialize(), visualArtifactOptions)
		const after = await renderPdf(file, visualArtifactOptions)
		expect(
			Buffer.from(after.pages[0]!.pixels).equals(
				Buffer.from(before.pages[0]!.pixels),
			),
		).toBe(true)
	}
})

it("reviews editable text strokes and the public tint controls", async () => {
	for (const [name, pdf] of [
		["process-stroke", strokeLabel(1)],
		["stroke-only", strokeLabel(1, false)],
		["two-point", strokeLabel(2, false)],
		["stroke-runs", strokeRuns()],
		...characterInks(),
		...strokeTransforms.map(
			([, kind]) => ["stroke-" + kind, strokeTransform(kind)] as const,
		),
	] as const) {
		const augmented = serializePdf(await withIllustratorEditing(pdf))
		await expect(augmented).toMatchPdfArtifact(
			"illustrator-" + name,
			visualArtifactOptions,
		)
		const before = await renderPdf(pdf.serialize(), visualArtifactOptions)
		for (const bytes of [
			augmented,
			serializePdf(compileIllustratorPdf(artworkFromPdf(pdf))),
		]) {
			const after = await renderPdf(bytes, visualArtifactOptions)
			expect(
				Buffer.from(after.pages[0]!.pixels).equals(
					Buffer.from(before.pages[0]!.pixels),
				),
			).toBe(true)
		}
	}
	for (const n of [1, 2]) {
		await expect(tintSteps(n).serialize()).toMatchPdfArtifact(
			"illustrator-public-tint-" + n,
			visualArtifactOptions,
		)
	}
})

it.each(["Courier", "Times-Roman"] as const)(
	"renders the custom font proof with %s on the public page",
	async (face) => {
		const output = compileIllustratorPdf(fontProof, {
			fonts: { DejaVuSans: face },
		})
		await expect(serializePdf(output)).toMatchPdfArtifact(
			"illustrator-custom-fonts-" + face,
			visualArtifactOptions,
		)
	},
)

it.each(["crpc6", "rgb"] as const)(
	"keeps the public %s page unchanged when assigning an Illustrator profile",
	async (name) => {
		const documentProfile = fixtureProfile(name)
		const art =
			name === "rgb" ? rgbPixel(documentProfile) : inkSwatches(documentProfile)
		const bytes = serializePdf(compileIllustratorPdf(art, { documentProfile }))
		await expect(bytes).toMatchPdfArtifact(
			"illustrator-profile-" + name,
			visualArtifactOptions,
		)
		const before = await renderPdf(
			serializePdf(compileIllustratorPdf(art)),
			visualArtifactOptions,
		)
		const after = await renderPdf(bytes, visualArtifactOptions)
		expect(
			Buffer.from(before.pages[0]!.pixels).equals(
				Buffer.from(after.pages[0]!.pixels),
			),
		).toBe(true)
	},
	30000,
)

it("renders the separately prepared CMYK pixel alongside untouched swatches", async () => {
	const documentProfile = fixtureProfile("crpc6")
	const doc = compileIllustratorPdf(await preparedRaster(documentProfile), {
		documentProfile,
	})
	await expect(serializePdf(doc)).toMatchPdfArtifact(
		"illustrator-profile-prepared",
		visualArtifactOptions,
	)
}, 30000)
