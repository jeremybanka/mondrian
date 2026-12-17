// SPDX-License-Identifier: MPL-2.0
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { prepareCmykImage } from "mondrian.pdf/print"
import { cmyk, separation, serializePdf, spot } from "mondrian.pdf"
import {
	compileIllustratorPdfAsync,
	type ArtworkDocument,
} from "mondrian.pdf/illustrator"

export function fixtureProfile(name: "crpc6" | "rgb") {
	return readFileSync(
		new URL(
			name === "crpc6"
				? "../tests/public/fixtures/print-images/CGATS21_CRPC6.icc"
				: "../tests/public/fixtures/mixed-color/sRGB-v2-micro.icc",
			import.meta.url,
		),
	)
}

export function inkSwatches(profile: Uint8Array): ArtworkDocument {
	const ink = separation("TestInk", {
		type: "exponential",
		zero: cmyk(0, 0, 0, 0),
		full: cmyk(0, 1, 0.5, 0),
		exponent: 1,
	})
	const box = { kind: "rectangle", width: 80, height: 80 } as const
	return {
		artboards: [{ name: "Swatches", width: 300, height: 120 }],
		blendingSpace: "DeviceCMYK",
		outputIntent: { identifier: "Test", profile },
		layers: [
			{
				name: "Inks",
				items: [
					{
						...box,
						name: "Process",
						at: [20, 20],
						fill: cmyk(0.2, 0.4, 0.6, 0.1),
					},
					{ ...box, name: "Quarter", at: [110, 20], fill: spot(ink, 0.25) },
					{
						...box,
						name: "Solid",
						at: [200, 20],
						fill: spot(ink, 1),
						paintState: {
							fillOverprint: true,
							strokeOverprint: false,
							overprintMode: 1,
						},
					},
				],
			},
		],
	}
}

export function rgbPixel(sourceProfile: Uint8Array): ArtworkDocument {
	return {
		artboards: [{ name: "RGB", width: 120, height: 120 }],
		blendingSpace: { rgbProfile: sourceProfile },
		layers: [
			{
				name: "Image",
				items: [
					{
						kind: "image",
						name: "Pixel",
						matrix: [80, 0, 0, 80, 20, 20],
						source: {
							width: 1,
							height: 1,
							data: Uint8Array.of(16, 136, 149),
							sourceProfile,
						},
					},
				],
			},
		],
	}
}

// Convert the tagged raster alone. Leave existing process and spot objects intact.
export async function preparedRaster(
	profile: Uint8Array,
): Promise<ArtworkDocument> {
	const source = await prepareCmykImage(
		{
			width: 1,
			height: 1,
			data: Uint8Array.of(16, 136, 149),
			sourceProfile: fixtureProfile("rgb"),
		},
		{
			destinationProfile: profile,
			renderingIntent: "relative-colorimetric",
			blackPointCompensation: true,
		},
	)
	const art = inkSwatches(profile)
	return {
		...art,
		artboards: [{ name: "Swatches", width: 390, height: 120 }],
		layers: [
			...art.layers,
			{
				name: "Raster",
				items: [
					{
						kind: "image",
						name: "Converted",
						matrix: [80, 0, 0, 80, 290, 20],
						source,
					},
				],
			},
		],
	}
}

if (import.meta.main) {
	const dir = process.argv[2] ?? "."
	const cmykProfile = fixtureProfile("crpc6"),
		rgbProfile = fixtureProfile("rgb")
	async function save(
		name: string,
		art: ArtworkDocument,
		documentProfile?: Uint8Array,
	) {
		const doc = await compileIllustratorPdfAsync(
			art,
			documentProfile ? { documentProfile } : {},
		)
		writeFileSync(join(dir, name + ".pdf"), serializePdf(doc))
	}
	await save("M166-output-only", inkSwatches(cmykProfile))
	await save("M167-assigned", inkSwatches(cmykProfile), cmykProfile)
	await save("M168-rgb", rgbPixel(rgbProfile), rgbProfile)
	await save("M172-prepared", await preparedRaster(cmykProfile), cmykProfile)
	if (process.argv[3]) {
		const profile = readFileSync(process.argv[3])
		await save("custom-assigned", inkSwatches(profile), profile)
	}
}
