import { build } from "vite"
import assert from "node:assert/strict"
import { execFile, spawn } from "node:child_process"
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const packageRoot = fileURLToPath(new URL("../", import.meta.url))
const consumer = await mkdtemp(join(tmpdir(), "mondrian-installed-guide-"))
try {
	const archive = join(consumer, "mondrian.tgz")
	await execFileAsync("pnpm", ["pack", "--out", archive], { cwd: packageRoot })
	await writeFile(
		join(consumer, "package.json"),
		JSON.stringify({
			name: "mondrian-guide-consumer",
			private: true,
			type: "module",
		}),
	)
	await execFileAsync(
		"pnpm",
		["add", "--prefer-offline", "--ignore-scripts", archive],
		{ cwd: consumer },
	)
	await checkBrowserBundle(consumer, false)
	await checkBrowserBundle(consumer, true)
	const installed = join(consumer, "node_modules", "mondrian.pdf")
	const manifest = JSON.parse(
		await readFile(join(installed, "package.json"), "utf8"),
	) as { bin: { mondrian: string } }
	assert.equal(manifest.bin.mondrian, "./dist/mondrian.mjs")
	const entry = join(installed, manifest.bin.mondrian)
	assert.ok((await readFile(entry, "utf8")).startsWith("#!/usr/bin/env node"))
	const bin = join(
		consumer,
		"node_modules",
		".bin",
		process.platform === "win32" ? "mondrian.cmd" : "mondrian",
	)
	await readFile(bin)
	const command = process.platform === "win32" ? process.execPath : bin
	const prefix = process.platform === "win32" ? [entry] : []
	const help = await execFileAsync(command, [...prefix, "--help"], {
		cwd: consumer,
	})
	assert.match(help.stdout, /Usage: mondrian/)
	await assert.rejects(
		execFileAsync(command, [...prefix, "--port", "invalid"], { cwd: consumer }),
		/Command failed/,
	)

	const child = spawn(command, [...prefix, "--port", "0"], {
		cwd: consumer,
		stdio: ["ignore", "pipe", "pipe"],
	})
	const closed = new Promise<void>((resolve) =>
		child.once("close", () => resolve()),
	)
	let stderr = ""
	child.stderr.on("data", (chunk: Buffer) => {
		stderr += chunk.toString()
	})
	try {
		const url = await new Promise<string>((resolve, reject) => {
			let stdout = ""
			const timeout = setTimeout(
				() => reject(new Error(`Guide startup timed out: ${stderr}`)),
				10000,
			)
			child.on("error", (error) => {
				clearTimeout(timeout)
				reject(error)
			})
			child.on("exit", (code) => {
				clearTimeout(timeout)
				reject(new Error(`Guide exited with ${code}: ${stderr}`))
			})
			child.stdout.on("data", (chunk: Buffer) => {
				stdout += chunk.toString()
				const match = /http:\/\/127\.0\.0\.1:\d+\//.exec(stdout)
				if (match) {
					clearTimeout(timeout)
					resolve(match[0])
				}
			})
		})
		for (const path of [
			"",
			"objects",
			"pages",
			"mondrian",
			"inspect?object=1%3A0",
		]) {
			const response = await fetch(new URL(path, url), {
				signal: AbortSignal.timeout(5000),
			})
			assert.equal(response.status, 200)
			assert.match(await response.text(), /How does a PDF work/)
		}
		for (const name of await readdir(
			join(installed, "dist", "app", "assets"),
		)) {
			const response = await fetch(new URL(`assets/${name}`, url), {
				signal: AbortSignal.timeout(5000),
			})
			assert.equal(response.status, 200)
			assert.ok((await response.arrayBuffer()).byteLength > 0)
		}
		assert.equal((await fetch(new URL("assets/missing.js", url))).status, 404)
		const proof = join(consumer, "verify-inspector.ts")
		await writeFile(
			proof,
			`
import assert from "node:assert/strict"
import { createPdfDocument, parsePdf, rectangle, rgb } from "mondrian.pdf"
import { inspectPdf } from "mondrian.pdf/inspect"
import { artworkFromPdf, compileArtworkPdf, compileIllustratorPdf, compileIllustratorPdfAsync, loadIllustratorFont, withIllustratorEditing, serializeIllustratorScript } from "mondrian.pdf/illustrator"
const artwork = {
  artboards: [{ name: "Proof", width: 100, height: 100 }],
  layers: [{ name: "Paper", items: [] }],
}
assert.ok(serializeIllustratorScript(artwork).startsWith("#target illustrator"))
assert.equal(inspectPdf(compileArtworkPdf(artwork)).pages.length, 1)
assert.equal(inspectPdf(compileIllustratorPdf(artwork)).pages.length, 1)
assert.deepEqual(await compileIllustratorPdfAsync(artwork), compileIllustratorPdf(artwork))
const customLabel = {
  kind: "pointText", at: [5, 60], text: "Hello",
  font: "ExampleSans-Regular", size: 12, fill: rgb(0, 0, 0),
}
const custom = { ...artwork, layers: [{ name: "Type", items: [customLabel] }] }
const bindings = { fonts: { "ExampleSans-Regular": "Helvetica" } }
assert.deepEqual(await compileIllustratorPdfAsync(custom, bindings), compileIllustratorPdf(custom, bindings))
const { readFile } = await import("node:fs/promises")
const source = await loadIllustratorFont(await readFile(${JSON.stringify(join(packageRoot, "tests/public/fixtures/source-sans/SourceSans3-Regular.ttf"))}))
const embedded = { ...custom, layers: [{ name: "Type", items: [{...customLabel,font:source.postscriptName}] }] }
const options = {fonts:{[source.postscriptName]:source}}
assert.deepEqual(await compileIllustratorPdfAsync(embedded, options),compileIllustratorPdf(embedded, options))
const pdf = createPdfDocument()
const mark = pdf.graphics(g => g.rectangle(10, 10, 80, 80).fill())
pdf.setPages(pdf.page({
  mediaBox: rectangle(0, 0, 100, 100),
  layers: [{ name: "Mark", content: [mark] }],
}))
assert.equal(artworkFromPdf(pdf).layers[0].name, "Mark")
const bytes = pdf.serialize()
assert.equal(inspectPdf(parsePdf(bytes)).pages.length, 1)
assert.deepEqual(artworkFromPdf(pdf), artworkFromPdf(parsePdf(bytes)))
assert.equal(inspectPdf(compileIllustratorPdf(artworkFromPdf(pdf))).pages.length, 1)
assert.deepEqual(await withIllustratorEditing(pdf), await withIllustratorEditing(pdf.compile()))
assert.equal(inspectPdf(await withIllustratorEditing(parsePdf(bytes))).pages.length, 1)
const label = pdf.text({
  name: "Title", at: [5, 60], lines: ["well-\\u200bknown"], leading: 12,
  font: pdf.standardFont("Helvetica"), size: 9,
  frame: { width: 84, height: 22, firstBaseline: 10, flow: "reflow", align: "center" },
})
pdf.setPages(pdf.page({mediaBox: rectangle(0,0,100,100), content: [pdf.group({name: "Notes", content: [label]})]}))
const group = artworkFromPdf(pdf).layers[0].items[0]
assert.equal(group.name, "Notes")
assert.equal(group.items[0].name, "Title")
assert.equal(group.items[0].kind, "areaText")
assert.equal(group.items[0].width, 84)
assert.equal(group.items[0].align, "center")
assert.deepEqual(group.items[0].lines, ["well-\\u200bknown"])
const publicLabel = artworkFromPdf(parsePdf(pdf.serialize())).layers[0].items[0]
assert.equal(publicLabel.kind, "pointText")
assert.equal(publicLabel.text, "well-known")
assert.equal(inspectPdf(await withIllustratorEditing(pdf)).pages.length, 1)
const response = await fetch(new URL("api/inspect", process.argv[2]), {
  method: "POST", headers: { "Content-Type": "application/pdf" }, body: bytes,
})
assert.equal(response.status, 200)
const { id } = await response.json()
const page = await fetch(new URL("api/inspect/" + id + "/page/1", process.argv[2]))
assert.equal(page.status, 200)
assert.equal(page.headers.get("content-type"), "image/png")
assert.ok((await page.arrayBuffer()).byteLength > 0)
assert.equal((await fetch(new URL("api/inspect/" + id, process.argv[2]), { method: "DELETE" })).status, 200)
`,
		)
		await execFileAsync(process.execPath, [proof, url], { cwd: consumer })
		process.stdout.write(
			"Installed-package check passed: browser bundles, lazy WASM, mondrian bin, bundled assets, direct routes, inspector API, and page rendering.\n",
		)
	} finally {
		child.kill("SIGTERM")
		await closed
	}
} finally {
	await rm(consumer, { recursive: true, force: true })
}

// Use the installed export conditions and production tree shaking. This
// catches Node imports in browser code as well as accidental eager WASM.
async function checkBrowserBundle(consumer: string, editable: boolean) {
	const input = join(consumer, "web-consumer.ts")
	await writeFile(
		input,
		`
 import { createPdfDocument } from "mondrian.pdf"
 import { artworkFromPdf, compileArtworkPdf, serializeIllustratorScript ${editable ? ", loadIllustratorFont, compileIllustratorPdfAsync, withIllustratorEditing" : ""} } from "mondrian.pdf/illustrator"
 Object.assign(globalThis, { createPdfDocument, artworkFromPdf, compileArtworkPdf, serializeIllustratorScript ${editable ? ", loadIllustratorFont, compileIllustratorPdfAsync, withIllustratorEditing" : ""} })
 `,
	)
	const result = await build({
		root: consumer,
		configFile: false,
		logLevel: "silent",
		build: { write: false, minify: false, rolldownOptions: { input } },
	})
	assert(!Array.isArray(result) && "output" in result)
	const chunks = result.output.filter((chunk) => chunk.type === "chunk")
	for (const chunk of chunks) {
		assert.doesNotMatch(
			// Rolldown labels modules with path comments, including restructure/src/Buffer.js.
			chunk.code.replace(/^\/\/ .*\/restructure\/src\/Buffer\.js$/gmu, ""),
			/\bBuffer\.|__vite-browser-external|node:(?:crypto|zlib)/u,
		)
	}
	const parsers = chunks.filter((chunk) =>
		chunk.moduleIds.some((id) => id.includes("/fontkit/")),
	)
	assert.equal(parsers.length, editable ? 1 : 0)
	if (editable) assert(parsers[0]!.isDynamicEntry)
	const codecs = chunks.filter((chunk) =>
		chunk.moduleIds.some((id) => id.includes("@hpcc-js/wasm-zstd")),
	)
	assert.equal(codecs.length, editable ? 1 : 0)
	if (editable) {
		const codec = codecs[0]!
		assert(codec.isDynamicEntry)
		assert(!chunks.some((chunk) => chunk.imports.includes(codec.fileName)))
	}
}
