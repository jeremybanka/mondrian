// SPDX-License-Identifier: MPL-2.0
import { expect, it } from "vite-plus/test"
import {
	array,
	createPdfDocument,
	dateString,
	dictionary,
	indirectObject,
	name,
	nameBytes,
	parsePdf,
	rectangle,
	reference,
	rgb,
	selectPdfOptionalContent,
	serializePdf,
	validatePdf,
	type PdfDictionary,
	type PdfDocument,
	type PdfDictionaryEntries,
	type PdfTextFrame,
} from "mondrian.pdf"
import {
	withIllustratorEditing,
	type IllustratorEditingOptions,
} from "mondrian.pdf/illustrator"

const mediaBox = rectangle(10, 20, 310, 180)
const frame: PdfTextFrame = {
	width: 130,
	height: 46,
	firstBaseline: 13,
	flow: "reflow",
}
function layeredDocument() {
	const pdf = createPdfDocument({
		version: "1.6",
		metadata: { title: "Original page", author: "Jem", producer: "Studio" },
		id: [new Uint8Array(16).fill(3), new Uint8Array(16).fill(5)],
	})
	const mark = pdf.rectangle({
		name: "Mark",
		at: [20, 30],
		width: 60,
		height: 30,
		fill: rgb(0.4, 0.1, 0.3),
	})
	const layer = pdf.optionalContentGroup({ name: "Paper" })
	pdf.setPages(
		pdf.pages(
			pdf.page({ mediaBox, content: [pdf.optionalContent(layer, [mark])] }),
		),
	)
	return { pdf, layer }
}

function pageOf(doc: PdfDocument) {
	return doc.objects.find(
		({ value }) =>
			(value as PdfDictionary)?.entries?.Type &&
			((value as PdfDictionary).entries.Type as { value?: string }).value ===
				"Page",
	)!
}

it("preserves the public object graph, trailer, layer handles and source bytes", async () => {
	const { pdf, layer } = layeredDocument()
	const source = pdf.compile()
	const bytes = serializePdf(source)
	const modified = new Date("2026-04-03T12:13:14Z")
	const result = await withIllustratorEditing(source, { modified })
	expect(result).not.toBe(source)
	expect(result.version).toBe("1.6")
	expect(result.root).toBe(source.root)
	expect(result.info).toBe(source.info)
	expect(result.id).toBe(source.id)
	const page = pageOf(source)
	for (const [i, object] of source.objects.entries())
		if (object !== page) expect(result.objects[i]).toBe(object)
	const before = (page.value as PdfDictionary).entries
	const after = (pageOf(result).value as PdfDictionary).entries
	for (const [key, value] of Object.entries(before))
		expect(after[key]).toBe(value)
	expect(after.LastModified).toEqual(dateString(modified))
	expect(after.PieceInfo).toMatchObject({
		entries: { Illustrator: { kind: "reference" } },
	})
	expect(serializePdf(source)).toEqual(bytes)
	expect(pdf.serialize()).toEqual(bytes)
	expect(validatePdf(parsePdf(serializePdf(result)))).toEqual([])
	expect(() =>
		selectPdfOptionalContent(result, { baseState: "ON", off: [layer] }),
	).not.toThrow()
	const authored = await withIllustratorEditing(pdf, { modified })
	expect(authored.objects.slice(0, source.objects.length)).toEqual(
		result.objects.slice(0, source.objects.length),
	)
	expect(
		serializePdf(await withIllustratorEditing(source, { modified })),
	).toEqual(serializePdf(result))
	await expect(withIllustratorEditing(result)).rejects.toThrow(
		/already contains Illustrator/u,
	)
})

function extendPage(extra: PdfDictionaryEntries) {
	const source = layeredDocument().pdf.compile()
	const page = pageOf(source)
	const value = dictionary(
		{ ...(page.value as PdfDictionary).entries, ...extra },
		[nameBytes(new Uint8Array([255])), 12],
	)
	return {
		...source,
		objects: source.objects.map((o) =>
			o === page ? indirectObject(o.objectNumber, value) : o,
		),
	}
}

it.each([false, true])(
	"merges third-party pieces (indirect %s) and preserves byte keys and page boxes",
	async (indirect) => {
		const existing = dictionary({
			Studio: dictionary({
				LastModified: dateString(new Date(0)),
				Private: 23,
			}),
		})
		const source = extendPage({
			PieceInfo: indirect ? reference(101) : existing,
			TrimBox: array(12, 22, 308, 178),
			BleedBox: array(...mediaBox),
		})
		if (indirect) source.objects.push(indirectObject(101, existing))
		const result = await withIllustratorEditing(source)
		const page = pageOf(result).value as PdfDictionary
		expect(page.byteEntries).toEqual(
			(pageOf(source).value as PdfDictionary).byteEntries,
		)
		expect(page.entries.TrimBox).toEqual(array(12, 22, 308, 178))
		expect(page.entries.BleedBox).toEqual(array(...mediaBox))
		expect(page.entries.ArtBox).toBeUndefined()
		expect(page.entries.CropBox).toBeUndefined()
		const pieces = indirect
			? result.objects.find((o) => o.objectNumber === 101)!.value
			: page.entries.PieceInfo
		expect(pieces).toMatchObject({
			entries: {
				Studio: existing.entries.Studio,
				Illustrator: { kind: "reference" },
			},
		})
		expect(validatePdf(parsePdf(serializePdf(result)))).toEqual([])
		expect(existing.entries).not.toHaveProperty("Illustrator")
	},
)

it("requires declared paragraph intent and honors authoring hints before the callback", async () => {
	const pdf = createPdfDocument()
	const font = pdf.standardFont("Helvetica")
	const description = {
		font,
		size: 12,
		leading: 16,
		at: [22, 120] as const,
		lines: ["Sea breezes bend", "the palms."],
	}
	const set = (hint?: PdfTextFrame) =>
		pdf.setPages(
			pdf.page({
				mediaBox,
				content: [pdf.text({ ...description, ...(hint && { frame: hint }) })],
			}),
		)
	set()
	await expect(withIllustratorEditing(pdf)).rejects.toThrow(/explicit frame/u)
	set(frame)
	const options: IllustratorEditingOptions = {
		areaText: () => {
			throw new Error("Unexpected inference")
		},
	}
	const editable = await withIllustratorEditing(pdf, options)
	const parsed = parsePdf(pdf.serialize())
	await expect(withIllustratorEditing(parsed)).rejects.toThrow(
		/explicit frame/u,
	)
	const restored = await withIllustratorEditing(parsed, {
		areaText: ({ lines }) => {
			expect(lines).toEqual(description.lines)
			return frame
		},
	})
	expect(serializePdf(restored)).toEqual(serializePdf(editable))
	const labels = await withIllustratorEditing(parsed, { areaText: () => null })
	expect(serializePdf(labels)).not.toEqual(serializePdf(restored))
	set({ ...frame, flow: "fixed" })
	expect(validatePdf(await withIllustratorEditing(pdf))).toEqual([])
})

it("fails before returning partial artwork or changing unsupported input", async () => {
	const { pdf } = layeredDocument()
	const box = pdf.graphics((g) => g.rectangle(25, 25, 20, 20).fill())
	pdf.setPages(pdf.page({ mediaBox }), pdf.page({ mediaBox }))
	expect(validatePdf(await withIllustratorEditing(pdf))).toEqual([])
	pdf.setPages(
		pdf.page({
			mediaBox,
			layers: [{ name: "Hidden", visible: false, content: [box] }],
		}),
	)
	expect(validatePdf(await withIllustratorEditing(pdf))).toEqual([])
	pdf.setPages(pdf.page({ mediaBox, content: [pdf.group({ content: [box] })] }))
	expect(validatePdf(await withIllustratorEditing(pdf))).toEqual([])
	const label = pdf.text({
		at: [12, 34],
		font: pdf.standardFont("Courier"),
		size: 12,
		text: "A",
	})
	pdf.setPages(pdf.page({ mediaBox, content: [label] }))
	expect(validatePdf(await withIllustratorEditing(pdf))).toEqual([])
	expect(validatePdf(await withIllustratorEditing(pdf.compile()))).toEqual([])
	const old = createPdfDocument({ version: "1.2" })
	old.setPages(old.page({ mediaBox }))
	await expect(withIllustratorEditing(old)).rejects.toThrow(/1.3/u)
	await expect(
		withIllustratorEditing(
			extendPage({
				Group: dictionary({
					S: name("Transparency"),
					I: true,
					K: false,
					CS: name("DeviceGray"),
				}),
			}),
		),
	).rejects.toThrow(/transparency blending space/u)
	const shared = extendPage({ PieceInfo: reference(90), Other: reference(90) })
	shared.objects.push(indirectObject(90, dictionary({})))
	await expect(withIllustratorEditing(shared)).rejects.toThrow(
		/shared PieceInfo/u,
	)
	await expect(
		withIllustratorEditing(extendPage({ PieceInfo: name("Other") })),
	).rejects.toThrow(/dictionary/u)
	await expect(
		withIllustratorEditing(
			extendPage({ Group: dictionary({ S: name("Transparency") }) }),
		),
	).rejects.toThrow(/transparency/u)
	await expect(
		withIllustratorEditing(extendPage({ CropBox: array(11, 22, 308, 178) })),
	).rejects.toThrow(/CropBox/u)
	await expect(
		withIllustratorEditing(
			extendPage({ Annots: array(dictionary({ Subtype: name("Text") })) }),
		),
	).rejects.toThrow(/annotations/u)
})

it("rejects catalog-level conflicts and targets the reachable page even when it comes last", async () => {
	const source = layeredDocument().pdf.compile()
	const root = source.objects.find(
		(o) => o.objectNumber === source.root.objectNumber,
	)!
	const withCatalog = (extra: PdfDictionaryEntries) => ({
		...source,
		objects: source.objects.map((o) =>
			o === root
				? indirectObject(
						o.objectNumber,
						dictionary({ ...(o.value as PdfDictionary).entries, ...extra }),
					)
				: o,
		),
	})
	await expect(
		withIllustratorEditing(withCatalog({ AcroForm: dictionary({}) })),
	).rejects.toThrow(/forms/u)
	await expect(
		withIllustratorEditing(
			withCatalog({ PieceInfo: dictionary({ Illustrator: dictionary({}) }) }),
		),
	).rejects.toThrow(/already contains/u)
	for (const [intents, reason] of [
		[array(dictionary({}), dictionary({})), /Unsupported output intents/u],
		[array(dictionary({ S: name("GTS_PDFX") })), /CMYK PDF\/X output profile/u],
	] as const)
		await expect(
			withIllustratorEditing(withCatalog({ OutputIntents: intents })),
		).rejects.toThrow(reason)
	const page = pageOf(source)
	const unrelated = indirectObject(100, page.value)
	const reordered = {
		...source,
		objects: [unrelated, ...source.objects.filter((o) => o !== page), page],
	}
	const augmented = await withIllustratorEditing(reordered)
	expect(augmented.objects[0]).toBe(unrelated)
	expect(
		(augmented.objects[source.objects.length]!.value as PdfDictionary).entries
			.PieceInfo,
	).toBeDefined()
})
