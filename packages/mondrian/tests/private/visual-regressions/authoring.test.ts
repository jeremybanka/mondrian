import { expect, it } from "vite-plus/test"
import {
	createPdfDocument,
	rectangle,
	rgb,
	serializePdf,
	type PdfTextStyle,
	type PdfPoint,
} from "../../../src/index.ts"
import { artworkFromPdf, compileArtworkPdf } from "../../../src/illustrator.ts"
import { renderPdf } from "../../../src/testing.ts"
import { visualArtifactOptions } from "./setup.ts"

it("renders declarative text, paint, groups and rotated cubic paths", async () => {
	const pdf = createPdfDocument()
	const paper = rgb(1, 0.96, 0.85)
	const green = rgb(0.03, 0.29, 0.25)
	const type: PdfTextStyle = {
		font: pdf.standardFont("Helvetica"),
		size: 13,
		fill: green,
	}
	const leaf = pdf.path({
		name: "Leaf",
		closed: true,
		fill: green,
		points: [
			{ at: [0, 0], incoming: [-14, 15], outgoing: [14, 15] },
			{ at: [0, 40], incoming: [9, 29], outgoing: [-9, 29] },
		],
	})
	const leaves = ([-50, 0, 50] as const).map((rotate) =>
		pdf.transform({ rotate }, [leaf]),
	)
	const sprig = pdf.group({
		name: "Sprig",
		content: [
			...leaves,
			pdf.path({
				closed: false,
				points: [{ at: [0, 0] }, { at: [0, -28] }],
				stroke: { width: 2, color: green, cap: "round" },
			}),
		],
	})
	const position: PdfPoint = [53, 57]
	pdf.setPages(
		pdf.page({
			mediaBox: rectangle(0, 0, 360, 120),
			layers: [
				{
					name: "Paper",
					content: [
						pdf.rectangle({ at: [0, 0], width: 360, height: 120, fill: paper }),
					],
				},
				{
					name: "Garden",
					content: [pdf.transform({ translate: position }, [sprig])],
				},
				{
					name: "Notes",
					content: [
						pdf.text({
							...type,
							name: "Title",
							size: 24,
							at: [108, 75],
							text: "Coastal garden",
						}),
						pdf.text({
							...type,
							name: "Advice",
							at: [108, 51],
							leading: 18,
							lines: [
								"Plant in the shelter of a hedge.",
								"Leave room for sea thrift to spread.",
							],
							frame: {
								width: 228,
								height: 40,
								firstBaseline: 11,
								flow: "reflow",
							},
						}),
					],
				},
			],
		}),
	)
	const bytes = pdf.serialize()
	await expect(bytes).toMatchPdfArtifact(
		"declarative-garden",
		visualArtifactOptions,
	)
	const art = artworkFromPdf(pdf)
	expect(art.layers[1]!.items[0]).toMatchObject({
		kind: "group",
		name: "Sprig",
	})
	const proof = serializePdf(
		compileArtworkPdf(art, { fonts: { ArialMT: "Helvetica" } }),
	)
	const render = async (data: Uint8Array) =>
		Buffer.from((await renderPdf(data, visualArtifactOptions)).pages[0]!.pixels)
	expect((await render(bytes)).equals(await render(proof))).toBe(true)
})
