// SPDX-License-Identifier: MPL-2.0
import { createHash } from "node:crypto"
import { zstdDecompressSync } from "node:zlib"
import { expect, it, vi } from "vite-plus/test"
import { editableCoastalGarden as garden } from "../../examples/coastal-garden.ts"
import { parsePdf, serializePdf, validatePdf } from "../../src/index.ts"
import {
	artworkFromPdf,
	compileArtworkPdf,
	compileIllustratorPdfAsync,
	serializeIllustratorScript,
	withIllustratorEditing,
} from "../../src/illustrator-browser.ts"
import {
	compileIllustratorPdf,
	compileIllustratorPdfAsync as nodeExport,
	withIllustratorEditing as nodeEditing,
} from "../../src/illustrator.ts"
import { compressIllustratorData } from "../../src/illustrator/zstd.ts"

const loaded = vi.hoisted(() => vi.fn())
vi.mock("@hpcc-js/wasm-zstd", async (original) => {
	loaded()
	return original()
})

it("loads the codec only for valid browser exports and reproduces the desktop-tested M67", async () => {
	const proof = compileArtworkPdf(garden, { fonts: { ArialMT: "Helvetica" } })
	const graph = parsePdf(serializePdf(proof))
	expect(artworkFromPdf(graph).layers).toHaveLength(3)
	expect(serializeIllustratorScript(garden)).toContain("Coastal garden")
	expect(serializePdf(await nodeExport(garden))).toEqual(
		serializePdf(compileIllustratorPdf(garden)),
	)
	await expect(
		compileIllustratorPdfAsync({ ...garden, artboards: [] }),
	).rejects.toThrow(/artboards/u)
	await expect(withIllustratorEditing(graph)).rejects.toThrow(/explicit frame/u)
	expect(loaded).not.toHaveBeenCalled()
	const options = { areaText: () => null }
	const augmented = withIllustratorEditing(graph, options)
	const modified = new Date("2026-01-05T07:23:45Z")
	const expected = compileIllustratorPdf(garden, { modified })
	const first = compileIllustratorPdfAsync(garden)
	const dated = compileIllustratorPdfAsync(garden, { modified })
	modified.setUTCFullYear(2001)
	const [a, b] = await Promise.all([first, dated])
	const bytes = serializePdf(a)
	expect(validatePdf(parsePdf(bytes))).toEqual([])
	// SHA-256 of M67-coastal-package.pdf, independently opened, edited and
	// saved in Illustrator 31.0.1. Keep this check independent of Node's codec.
	expect(createHash("sha256").update(bytes).digest("hex")).toBe(
		"9d47e9401013cde40ccd5964536734705005f370b59cc7006e83b43cb0115197",
	)
	expect(b.id).toEqual(expected.id)
	expect(b.info).toEqual(expected.info)
	expect(serializePdf(await compileIllustratorPdfAsync(garden))).toEqual(bytes)
	expect(serializePdf(await augmented)).toEqual(
		serializePdf(await nodeEditing(graph, options)),
	)
	expect(loaded).toHaveBeenCalledTimes(1)
})

it.each([128, 256, 65791, 65792, 2 ** 21, 2 ** 21 + 1])(
	"round-trips %i bytes across Zstandard size and window boundaries",
	async (length) => {
		const data = Buffer.alloc(length)
		for (let i = 0; i < length; i++) data[i] = i % 53
		const compressed = await compressIllustratorData(data)
		expect(compressed[4]).toBe(0)
		expect(compressed.length).toBeLessThan(data.length)
		expect(zstdDecompressSync(compressed).equals(data)).toBe(true)
	},
)
