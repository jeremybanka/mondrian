# mondrian.pdf

<a aria-label="NPM version" href="https://www.npmjs.com/package/mondrian.pdf">
	<img
		alt="NPM Version"
		src="https://img.shields.io/npm/v/mondrian.pdf?style=for-the-badge"
	>
</a>
<a
	aria-label="Dependencies 3"
	href="https://github.com/jeremybanka/mondrian/blob/main/packages/mondrian/package.json"
>
	<img
		alt="Dependencies 3"
		src="https://img.shields.io/badge/dependencies-3-blue?style=for-the-badge"
	>
</a>
<a aria-label="Coverage" href="https://recoverage.cloud/">
	<img
		alt="Coverage"
		src="https://img.shields.io/endpoint?url=https%3A%2F%2Frecoverage.cloud%2Fshields%2F7SNBWB_Aesq2QClC7jZrL%2Fmondrian"
	>
</a>

A strongly typed TypeScript interface for constructing PDF files.

Use the semantic document builder for normal authoring. It owns the page tree,
tracks content resources, and derives redundant PDF fields. Drop down to the
object builder when you need direct control over PDF names, dictionaries,
arrays, streams, and indirect references.

## Install

```sh
pnpm add mondrian.pdf
```

## Explore the PDF field guide

The package includes an interactive browser application about PDF bytes, objects, references, page trees, drawing commands, and Mondrian’s model. Launch it using the installed `node_modules/.bin/mondrian` command:

```sh
pnpm exec mondrian
# Choose a different port or listen address:
pnpm exec mondrian --port 4010 --host 127.0.0.1
```

Open the URL printed in the terminal. The default is `http://127.0.0.1:3000/`. The Node server serves the browser assets bundled with the package, supports direct chapter URLs, and works from any working directory. No Vite installation or development server is required. Use `mondrian --help` for options and Ctrl+C to stop it.

Choose **Inspect a PDF** or drop a file onto the application to explore its object graph, references, fields, streams, palette usage, embedded bitmaps, ICC profiles, original pages, and supported ink plates. The original file remains unchanged. See [PDF inspection](docs/inspection.md) for supported previews, limits, and the browser-safe `mondrian.pdf/inspect` API.

## Create a PDF

```ts
import { writeFile } from "node:fs/promises"
import { createPdfDocument, pageSizes } from "mondrian.pdf"

const pdf = createPdfDocument({
	metadata: {
		title: "Hello",
	},
})

const helvetica = pdf.standardFont("Helvetica")

const page = pdf.page({
	mediaBox: pageSizes.letter,
	content: [
		pdf.text((text) =>
			text.font(helvetica, 12).moveText(72, 720).show("Hello, PDF!"),
		),
	],
})

pdf.setPages(page)

await writeFile("hello.pdf", pdf.serialize())
```

## Add layers to a PDF page

List layers from back to front. Mondrian registers the PDF optional content groups, binds page resources and puts the frontmost layer at the top of the viewer’s Layers panel. Layers require PDF 1.5 or later.

```ts
import {
	createPdfDocument,
	rectangle,
	rgb,
	type PdfTextStyle,
} from "mondrian.pdf"

const pdf = createPdfDocument()
const style: PdfTextStyle = {
	font: pdf.standardFont("Helvetica"),
	size: 14,
	fill: rgb(0.03, 0.29, 0.25),
}
const paper = pdf.rectangle({
	name: "Background",
	at: [0, 0],
	width: 360,
	height: 160,
	fill: rgb(1, 0.96, 0.85),
})
const title = pdf.text({
	...style,
	name: "Title",
	at: [24, 110],
	size: 28,
	text: "Coastal garden",
})
const advice = pdf.text({
	...style,
	name: "Advice",
	at: [24, 75],
	lines: [
		"Plant in the shelter of a hedge.",
		"Leave room for sea thrift to spread.",
	],
	leading: 20,
	frame: { width: 312, height: 60, firstBaseline: 14, flow: "reflow" },
})
pdf.setPages(
	pdf.page({
		mediaBox: rectangle(0, 0, 360, 160),
		layers: [
			{ name: "Paper", content: [paper] },
			{ name: "Typography", content: [title, advice] },
		],
	}),
)
```

Each `PdfPageLayer` has a name, a content array and optional initial visibility. For example, `{ name: "Guides", visible: false, content: [guide] }` starts hidden. Plain page `content` paints underneath the layers. Use an empty content array to include an empty layer.

Matching names across pages share one toggle. Specify visibility once or repeat the same value. Layers default to visible. Names must be unique within a page, and the relative order of shared layers must be consistent across pages. Only pages included in `setPages()` contribute layers.

For independent groups with the same display name, processing steps or explicit proof selection by handle, use `optionalContentGroup()` and `optionalContent()`. These groups remain independent of declarative layers. When both APIs are used, the viewer lists declarative layers above the explicitly configured groups.

### Compose reusable content

Coordinates are points from the lower left. The standalone `rectangle(xMin, yMin, xMax, yMax)` describes page bounds. The builder method `pdf.rectangle({ at, width, height, ... })` paints a shape.

- Use `pdf.text({ ...style, at, text })` for a label or supply `lines` and positive `leading` for explicit lines. For framed text, `at` is the left edge at the first baseline. Set `frame.align` to `"left"` (default), `"center"` or `"right"`. Mondrian checks that the baselines fit and positions each supplied line without wrapping or clipping. An editor can recompose a `"reflow"` frame or keep hard returns with `"fixed"`.
- Share a `PdfTextStyle` or `PdfPaint` by spreading it into several descriptions. Text and shapes take a fill, a stroke or both. For hollow letters use `stroke: { color, width: 1 }` without a fill. Include `fill` to paint the interiors too. Omitting both keeps the default text fill. Text callbacks support `.lineWidth()` and `.lineCap()` alongside `.renderingMode()`. PDF supports gray, RGB, CMYK, spot inks and explicit `paintState`. For curves, give anchors absolute `incoming` and `outgoing` control points. Add `subpaths` and choose `fillRule: "evenodd"` for holes independent of winding.
- Use `pdf.group({ name: "Heading", content: [title, advice] })` for a logical group with scoped graphics state. Use `pdf.form` when you need a reusable PDF XObject with a bounding box. Place an image from the same builder with `pdf.placeImage({ image, at: [24, 24], width: 96, height: 64 })`.
- `pdf.transform({ translate: [24, 30], rotate: 30, scale: 2 }, [title])` scales first, rotates counterclockwise in degrees about the local origin, then translates. Scale can also be an `[x, y]` pair. Six-number matrices and the existing text and graphics callbacks remain available.

## Create editable Illustrator artwork

To keep your original Mondrian page and add native Illustrator editing, pass the builder from the layer example to `withIllustratorEditing`. This experimental API works in browsers and Node.js.

```ts
import { serializePdf } from "mondrian.pdf"
import { withIllustratorEditing } from "mondrian.pdf/illustrator"

const editable = await withIllustratorEditing(pdf)
const bytes = serializePdf(editable)
```

The result is a new `PdfDocument`. Mondrian compiles the builder once and derives the private Illustrator artwork from the same authoring information. A PDF viewer sees the original page. Illustrator can use the named objects and reflowing frame. The input stays unchanged. Finish editing the source before export, since subsequent changes to public page content would leave the private artwork stale.

- The exporter keeps the PDF version, document information, IDs, page boxes, content streams, resources and optional content configuration. Each page refers to the same Illustrator editing data through its `PieceInfo` and sets `LastModified`. Serialization writes a new file with new offsets. This does not preserve signed bytes.
- You can also pass `pdf.compile()` or `parsePdf(bytes)`. The public operators lack item names and frame geometry. Single lines default to point labels. For a multiline run, supply a known frame with `areaText` or explicitly return `null` for separate labels. The live builder’s `frame` takes precedence.
- Unsupported content rejects the promise. Use PDF 1.3 or later, flat layers and nested artwork groups, solid process or supported spot paths and standard WinAnsi text. Illustrator uses installed fonts and recomposes reflowing stories. Its line breaks and font metrics can differ from the public page. Embedded custom PDF fonts, mixed process color models, arbitrary transparency groups, annotations and existing Illustrator data are among the rejected cases. See [experimental support](#experimental-editable-pdf-support) for naming and text limits.

### Align an editable paragraph and allow a break

Use `frame.align` on the builder or `align` directly on an `areaText` item. The public PDF measures each supplied line using the selected PDF face and spacing. Illustrator gets the original frame and paragraph alignment, so widening the frame can recompose the words around the new center.

```ts
const heading = pdf.text({
	at: [20, 70],
	font: pdf.standardFont("Helvetica"),
	size: 12,
	leading: 16,
	lines: ["well-\u200b", "known"],
	frame: {
		width: 44,
		height: 44,
		firstBaseline: 14,
		flow: "reflow",
		align: "center",
	},
})
```

The PDF shows two centered lines. The editable story contains `well-\u200bknown`. U+200B allows a break after the literal hyphen. It contributes no glyph or advance to the PDF. For a single reference line, use `lines: ["well-\u200bknown"]`. Reflow normally joins lines with a space, but a trailing U+200B already supplies the boundary. Fixed flow always inserts a hard return.

Count UTF-16 units in the joined story for `runs`, including U+200B and excluding the final return. For example, style `well-\u200b` and `known` with lengths 6 and 5. Pass the live builder to `withIllustratorEditing` to keep these editing hints. A compiled public PDF cannot recover the omitted character or infer the original frame from aligned lines. The WinAnsi exception applies only to area text. Point labels and low-level `show` still require encodable text.

### Start from an artwork description

Use `ArtworkDocument` directly when designing for Illustrator, exporting a script or generating both representations from scratch.

For a standalone `.ai` file, open the editable PDF or run the script in Illustrator, then use **Save As → Adobe Illustrator**. Mondrian generates the editable PDF without Illustrator. It does not write `.ai` files directly.

```ts
import { writeFile } from "node:fs/promises"
import { rgb, serializePdf } from "mondrian.pdf"
import {
	type ArtworkDocument,
	compileArtworkPdf,
	compileIllustratorPdf,
	serializeIllustratorScript,
} from "mondrian.pdf/illustrator"

const artwork: ArtworkDocument = {
	artboards: [{ name: "Garden", width: 360, height: 160 }],
	layers: [
		{
			name: "Typography",
			items: [
				{
					kind: "areaText",
					name: "Advice",
					at: [24, 110],
					width: 312,
					height: 90,
					firstBaseline: 16,
					font: "ArialMT",
					size: 15,
					leading: 20,
					fill: rgb(0.1, 0.23, 0.19),
					flow: "reflow",
					lines: [
						"Start with plants that bend in the wind.",
						"Leave room for sea thrift to spread.",
					],
				},
			],
		},
	],
}

await writeFile("garden.jsx", serializeIllustratorScript(artwork))
const proof = compileArtworkPdf(artwork, { fonts: { ArialMT: "Helvetica" } })
await writeFile("garden.pdf", serializePdf(proof))
const editable = compileIllustratorPdf(artwork)
await writeFile("garden-editable.pdf", serializePdf(editable))
```

- Run `garden.jsx` with **File → Scripts → Other Script…** in Illustrator to create an unsaved RGB document. The script supports groups, simple point and area text and multiple artboards. Use editable PDF output for mixed runs, transformed type and advanced text styling.
- `garden.pdf` uses standard PDF optional content groups and contains no private Illustrator data. Illustrator may split lines or flatten layers on import.
- `garden-editable.pdf` contains a standard layered page and a separately generated Illustrator document in the page’s `PieceInfo`. Generation works in browsers and Node.js without an Illustrator installation, template or saved specimen. Regenerate both representations from the artwork after edits. Changing the compiled PDF page alone leaves the Illustrator artwork out of sync.

### Clip a group to a vector path

Use a closed contour as the group’s `clip`. For example, these two curved segments form a lens. The full rectangle and label remain independently editable in Illustrator.

```ts
import {
	createPdfDocument,
	rectangle,
	rgb,
	type PdfPathGeometry,
} from "mondrian.pdf"
import { withIllustratorEditing } from "mondrian.pdf/illustrator"

const pdf = createPdfDocument()
const lens: PdfPathGeometry = {
	closed: true,
	points: [
		{ at: [10, 50], incoming: [30, 10], outgoing: [30, 90] },
		{ at: [150, 50], incoming: [130, 90], outgoing: [130, 10] },
	],
}
const tile = pdf.group({
	name: "Lens",
	clip: lens,
	content: [
		pdf.rectangle({
			at: [0, 0],
			width: 160,
			height: 100,
			fill: rgb(0, 0.38, 0.48),
		}),
		pdf.text({
			at: [56, 45],
			text: "Water",
			font: pdf.standardFont("Helvetica"),
			size: 16,
			fill: rgb(1, 1, 1),
		}),
	],
})
pdf.setPages(pdf.page({ mediaBox: rectangle(0, 0, 160, 100), content: [tile] }))
const editable = await withIllustratorEditing(pdf)
```

For an artwork export, use `{ kind: "group", clip: lens, items }`. All anchors and handles are absolute in the group’s coordinate space. The last outgoing and first incoming handles define the closing curve. The mask contributes no paint. Add closed `subpaths` and use `fillRule: "evenodd"` to cut alternating holes, or use the default `"nonzero"` and reverse the inner contour to make a hole. Apply a builder transform to the whole group to move mask and contents together.

Artwork groups still accept a matrix transforming the unit square. When reading an artwork group, check `clip && "points" in clip` for vector geometry. See the [rounded bands, compound holes and rotated image example](examples/illustrator-vector-clips.ts) and the [desktop evidence](docs/illustrator-pdf.md#vector-clipping-groups).

### Embed a font subset in the public PDF

When you compile from artwork, pass the bytes of each licensed static TrueType or OpenType CFF face to `loadIllustratorFont`. Use its PostScript name for the artwork’s `font` and the matching entry in `fonts`. For example, given `fontBytes: Uint8Array` for Source Sans 3 Regular and artwork using `font: "SourceSans3-Regular"`, you can write the following.

```ts
import {
	compileIllustratorPdfAsync,
	loadIllustratorFont,
} from "mondrian.pdf/illustrator"

const face = await loadIllustratorFont(fontBytes)
const editable = await compileIllustratorPdfAsync(artwork, {
	fonts: { [face.postscriptName]: face },
})
```

Reuse the loaded face across exports. The parser loads on demand in browsers and Node.js. Each PDF embeds just the glyphs it uses and a Unicode map for search and copying. For each supplied line, Mondrian shapes each style run separately, measures the same advances it draws, and applies the frame alignment. U+200B in area text stays in the Illustrator story and contributes no glyph or advance to the public page.

Install the matching faces for **editing** in Illustrator. An embedded PDF subset is enough for PDF readers, but Illustrator can substitute missing fonts in its separate editable document. It recomposes live stories using its own layout engine. Check overset and line breaks with your installed versions.

Use trusted, licensed, standalone static fonts with TrueType or CFF1 outlines. Collections, WOFF, variable and color fonts, restrictive embedding flags, name mismatches and missing glyphs fail explicitly. Use horizontal left-to-right text. Reordering, glyph offsets and ambiguous Unicode mappings are unsupported. This is not a general complex-script layout engine. The same mapping works with `compileArtworkPdf` and Node’s synchronous `compileIllustratorPdf`. See the [two-face example](examples/illustrator-embedded-fonts.ts).

### Use an installed Illustrator font with a PDF substitute

For artwork that specifies `font: "DejaVuSans"`, map its PostScript name to a standard face for PDF viewers. Both `compileIllustratorPdfAsync` and the synchronous `compileIllustratorPdf` accept the same `fonts` mapping as `compileArtworkPdf`.

```ts
import { compileIllustratorPdfAsync } from "mondrian.pdf/illustrator"

const editable = await compileIllustratorPdfAsync(artwork, {
	fonts: { DejaVuSans: "Helvetica" },
})
```

Illustrator receives the exact mapped key for point text, area frames and individual style runs. Use the font’s PostScript name (OpenType name ID 6), including a separate key for each weight or style. Install those faces wherever you edit the file. String bindings select standard substitutes without embedding font bytes. Mondrian does not check locally installed fonts. Illustrator can report missing fonts.

Choose one of the twelve standard WinAnsi Helvetica, Times or Courier faces for each substitute. The mapping overrides individual defaults and leaves other built-in mappings intact. Unmapped custom names fail export. A substitute can change letterforms, spacing and line widths. PDF viewers display the supplied reference lines. Illustrator recomposes reflowing paragraphs using the installed face, so check line breaks and overset in both outputs.

This option applies when compiling from artwork. `withIllustratorEditing` keeps an existing PDF’s page and resources unchanged. The separate `artworkFromPdf` import mapping runs in the opposite direction, from PDF BaseFont to Illustrator name.

### Assign an Illustrator document profile

A PDF output intent describes the printing condition. Illustrator also stores a profile for its editable document. Supply the original ICC bytes as `documentProfile` to `compileIllustratorPdf`, `compileIllustratorPdfAsync` or `withIllustratorEditing` to set that profile explicitly. Omit the option to leave the native profile unassigned, even if the PDF has an output intent.

```ts
import { serializePdf } from "mondrian.pdf"
import { compileIllustratorPdfAsync } from "mondrian.pdf/illustrator"

// pressProfile contains the printer's CMYK ICC bytes.
const editable = await compileIllustratorPdfAsync(
	{
		...artwork,
		blendingSpace: "DeviceCMYK",
		outputIntent: { identifier: printingCondition, profile: pressProfile },
	},
	{ documentProfile: pressProfile },
)
const bytes = serializePdf(editable)
```

Assignment leaves the process numbers, spot definitions, tints, overprint and image samples alone. Use one compatible RGB or CMYK profile per document. CMYK requires an output profile. The supplied bytes must match any existing CMYK output intent, RGB blending profile or tagged RGB image profile. The exporter checks the ICC header and tag bounds up to 16 MiB. It does not check every ICC tag or predict a particular Illustrator color policy. Check assignment in **Edit → Assign Profile** and verify the document profile label under **Save Adobe PDF → Output**. Illustrator 2027 on macOS showed the working space in the assignment dropdown even when a different document profile was active. Inspect the actual plates before delivery. See [profile proofs and limits](docs/illustrator-pdf.md#document-profiles).

To include a tagged RGB raster in CMYK artwork, explicitly convert just that image before placing it. In Node.js, `prepareCmykImage` accepts PNG/JPEG bytes or decoded `PdfRgbImageData`. It keeps straight alpha separate and honors the tagged rendering intent unless you override it. The default intent for unmarked images is relative colorimetric.

```ts
import { prepareCmykImage } from "mondrian.pdf/print"

const source = await prepareCmykImage(taggedRgb, {
	destinationProfile: pressProfile,
	blackPointCompensation: true,
})
const image = {
	kind: "image",
	matrix: [80, 0, 0, 80, 290, 20],
	source,
} as const
```

Place `image` alongside the original CMYK paths and named inks. Use the same `pressProfile` for the output intent and native assignment. The [example](examples/illustrator-profiles.ts) shows the complete workflow. For mixed vector paint, see the [explicit print preparation policy](docs/mixed-color-print.md) and [editable import limits](docs/illustrator-pdf.md#document-profiles). Direct mixed RGB/CMYK editing remains unsupported.

### Export an editable PDF in a browser

Use the bytes from the `withIllustratorEditing` example above to create a browser download. If you already have an `ArtworkDocument`, use `compileIllustratorPdfAsync(artwork)` to generate a new PDF from it. Both APIs return a promise of a `PdfDocument`.

```ts
const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" })
```

In a browser, the first valid editable export dynamically imports the Zstandard encoder and initializes WebAssembly. Subsequent calls reuse the encoder. The module includes its WASM bytes. Use a bundler with code splitting and deploy the lazy chunk alongside the application. No Node polyfills, separate WASM asset or compression service are needed. If loading or initializing the encoder fails, the promise rejects.

The main PDF library, the artwork bridge, JSX generation and standard PDF export do not load this encoder. On Node.js both asynchronous APIs and the Node-only synchronous `compileIllustratorPdf` use native `node:zlib` Zstandard compression.

### Convert a Mondrian PDF to artwork

Pass the live Mondrian builder to `artworkFromPdf(pdf)` to keep object names, group hierarchy and exact text frames, including one-line paragraphs. This route reads the builder directly. Explicit frame geometry takes precedence over the `areaText` callback. Groups must stay within one layer. The script and editable PDF exporters support nested groups and hidden layers.

Passing `pdf.compile()` or `parsePdf(bytes)` reads public PDF page content. Ordinary PDF output contains the visible drawing and optional-content layers. It omits the builder’s editing hints. Both routes return an ordinary `ArtworkDocument` and ignore private Illustrator data.

```ts
import { readFile, writeFile } from "node:fs/promises"
import { parsePdf, serializePdf } from "mondrian.pdf"
import {
	type IllustratorEditingOptions,
	artworkFromPdf,
	withIllustratorEditing,
	serializeIllustratorScript,
} from "mondrian.pdf/illustrator"

const pdf = parsePdf(await readFile("garden.pdf"))
const options: IllustratorEditingOptions = {
	areaText: ({ lines }) =>
		lines.length > 1
			? { width: 312, height: 90, firstBaseline: 16, flow: "reflow" }
			: null,
}
const artwork = artworkFromPdf(pdf, options)
await writeFile("from-pdf.jsx", serializeIllustratorScript(artwork))
await writeFile(
	"from-pdf.pdf",
	serializePdf(await withIllustratorEditing(pdf, options)),
)
```

The example supplies the known dimensions of a paragraph. PDF records glyph positions but usually omits the original frame and the distinction between hard and soft breaks. Only the standalone `artworkFromPdf` bridge infers a frame. Without a callback, compatible lines advanced with `nextLine()` inside one text object become a reflowing frame extending to the right edge of the artboard. Its top sits one font size above the first baseline and its bottom a quarter of a font size below the last. Independently positioned labels and separate text objects stay separate. The callback receives each candidate, including single lines, and can return a frame or `null` for point labels. Check the result for overflow and unintended rewrapping.

- Each page becomes an artboard in points. The bridge applies page origins, rotations, user units and content transforms. PDF optional content groups supply layer names and initial visibility. Paint order takes precedence over panel order. Unlayered artwork gets generated layers. The public PDF reader reconstructs shared clipping scopes but cannot recover arbitrary logical groups or object names. Both routes generate artboard names and omit embedded fonts and general metadata.
- The bridge reads RGB, gray, CMYK and linear CMYK or RGB spot paint, solid strokes, rectangles, straight and cubic paths, compound contours, simple Form XObjects and WinAnsi text with invertible transforms. The 12 standard WinAnsi faces map to installed Arial, Times New Roman and Courier New variants by default. Use `fonts` to map PDF BaseFont names to installed Illustrator PostScript names. Text converted to outlines remains paths.
- Conversion throws on unsupported painting operations, with the page, operator and decoded offset when available. Examples include image masks with mattes, nonlinear spot tints, non-normal blending, clipping combined with painting in one path operation, dashes, nonuniform strokes, positioned glyphs, custom character maps and conflicting layer orders. Form instances expand into independent artwork. A Form boundary that may cut into artwork becomes a clipping group, including when the Form is rotated. The PDF reader accepts explicitly closed paths followed by `W n` or `W* n`, including compound contours and transformed rectangles. It groups contiguous children sharing a clip on the same layer. The output format still has its own restrictions.

Run `node packages/mondrian/examples/illustrator-from-pdf.ts` after building to produce the Coastal Garden and compound-path comparisons as PDFs and scripts.

### Experimental editable PDF support

Use printable ASCII artboard names. Multiple pages share one editing dictionary. Artboards are top-aligned, spaced 36 pt apart and wrapped into rows within a 16,382 pt square. Keep artwork within its page to avoid overlapping adjacent boards. Layers support initial visibility and artwork-level locking. Groups nest within layers. Repeated names, punctuation and spaces get distinct XML identifiers. Use nonempty layer and item names without control characters or supplementary Unicode characters. Mondrian saves an opening view centered on the combined artboard bounds. The exact zoom and visible area depend on the Illustrator workspace.

- **Paths** support solid fills and strokes, and compound contours with nonzero or even-odd winding. Use RGB or CMYK process paint per document. Gray retains its channel. Named path inks need a linear tint from unprinted paper to a CMYK or RGB alternate. CMYK and spot paths support overprint mode 1. ICC-qualified spot alternates and mixed RGB and CMYK process colors are rejected. Print colors require PDF output. No print color accuracy is implied.
- **Text** supports WinAnsi point labels and area text, mixed font and color runs, horizontal scaling, baseline shift and affine transforms. By default, standard Helvetica, Times and Courier variants use the corresponding Arial, Times New Roman and Courier New PostScript names. Install these fonts before opening the PDF. Use fill, stroke, both or invisible text. Editable strokes support butt, round and square caps, rotation, uniform scaling and positive horizontal character scaling. The text matrix scales the glyphs alone. An outer graphics transform also scales the stroke. Use positive widths and horizontal factors representable to five decimal places, with default joins and miter limits. Hairlines, shear and nonuniform stroke matrices are rejected. Character and word spacing must convert to whole thousandths of an em. Word spacing is encoded as tracking on existing spaces.
- **Text inks** support linear paper-to-CMYK and paper-to-RGB spot alternates for fills and strokes. Use `spot(ink, tint)`, `.spotFill(ink, tint)` or `.spotStroke(ink, tint)`. For CMYK and spot paints, set `fillOverprint` and `strokeOverprint` independently in `paintState` with `overprintMode: 1`. Nonlinear alternates are supported by ordinary PDF export and rejected for Illustrator editing. For the scope of first-edit checks on area text, see the [paragraph tests](docs/illustrator-pdf.md#independent-area-text-retest). See the [desktop results and example](docs/illustrator-pdf.md#live-text-inks).
- **Paragraphs** support [alignment and optional breaks](#align-an-editable-paragraph-and-allow-a-break). Reflow joins lines with spaces unless the preceding line ends in U+200B. Fixed flow uses hard returns. Each frame has an explicit fixed first baseline. Point labels use 120% leading. Text engine values use five decimal places. Check recomposition and overflow in Illustrator. See the [tested text cases and limits](docs/illustrator-pdf.md#live-text-strokes-and-spot-alternates).
- **Images** support baseline gray and RGB JPEGs, and eight-bit RGB or CMYK samples with optional straight alpha. Each image has a unit-square placement matrix. The public page keeps its original image streams and profiles. Native image data contains decoded samples. Use one RGB profile or one CMYK destination profile. Per-image intent overrides, conflicting profiles and more than 256 MiB of expanded native samples are rejected. Parsed streams also have decoding limits. M92 and M93 exercised RGB images and alpha on macOS Illustrator 31.0.1. See the [separate ICC assignment checks](docs/illustrator-pdf.md#document-profiles). JSX does not embed images.
- **Modification dates** for the page and Illustrator artwork default to the Unix epoch for reproducible output. Pass `modified` to set both.

**Earlier proofs verified in Illustrator 31.0.1 on macOS.** Two `withIllustratorEditing` examples each passed a preserving PDF save and reopen. A Coastal Garden paragraph remained editable, and two filled and stroked compound paths remained independently movable. The compound paths used closed rectangular contours and covered both winding rules. A separate check of the current Coastal Garden export confirmed a centered opening view, correct Sun coordinates, live title and paragraph reflow. Two unequal artboards also opened together in full. The earlier artwork-first Coastal Garden example retained editable text and paths through three generations each of preserving PDF and PDF-compatible AI saves.

When saving an edited PDF in Illustrator, enable **Preserve Illustrator Editing Capabilities** to keep native layers and live paragraphs. Other Illustrator versions and Windows remain unverified. See the [verification notes](https://github.com/jeremybanka/mondrian/blob/main/packages/mondrian/docs/illustrator-pdf.md) for tested presets, browser checks and coverage limits.

### Artwork conventions

- List layers and items from back to front. Set `visible: false` to hide a layer initially and `locked: true` to lock it in Illustrator. Each artboard becomes a PDF page. Set a top-level item’s zero-based `artboard` index to place it on another board. Groups inherit placement and flatten in PDF.
- Coordinates are points from the bottom left of the artboard. A rectangle starts at its bottom left. A path uses absolute `at`, `incoming` and `outgoing` coordinates for each anchor, including the closing segment. Shapes accept solid fills and strokes. To make a compound path, add `subpaths` with their own `points` and `closed` flags. All contours share the same paint. Set `fillRule` to `"evenodd"` to alternate filled regions and holes. The default is `"nonzero"`. The PDF graphics builder accepts the same optional rule in `fill()` and `fillAndStroke()`.
- Use `pointText` for a single label and `areaText` for a paragraph. Both start at the first baseline. `firstBaseline` sets the distance down from the frame top where Illustrator supports it. The PDF draws the supplied lines at the specified leading. Illustrator recomposes `"reflow"` text or inserts hard returns for `"fixed"`. Check the resulting frame for rewrapping or overflow, especially after substituting fonts.
- Supply Illustrator PostScript font names. Set `fallbackFonts` on the script serializer to allow substitutions in preference order. The script reports substitutions and stops if no requested face is available. Set `fitFallback: true` on a reflow frame to let Illustrator narrow it when a substitute can reproduce the reference breaks.
- PDF output supports WinAnsi text with the standard Helvetica, Times and Courier faces. Map other font names to loaded subsets or standard substitutes with `fonts`. Font metrics can differ between outputs. JSX supports Unicode independently of the PDF proof.

Run `node packages/mondrian/examples/coastal-garden.ts` from the repository root to write all three Coastal Garden files in the current directory. An optional argument selects an existing output directory. See the [full example](https://github.com/jeremybanka/mondrian/blob/main/packages/mondrian/examples/coastal-garden.ts) for curved illustration paths and a reflowing paragraph.

## Visual artifact testing

Import `mondrian.pdf/vitest` to register a matcher that renders serialized PDF
bytes and maintains reviewable PNG artifacts:

```ts
import { expect, it } from "vitest"
import "mondrian.pdf/vitest"

it("renders the invoice", async () => {
	const invoice = createInvoice()

	await expect(invoice.serialize()).toMatchPdfArtifact("invoice")
})
```

Local test runs update the artifact directory beside the test file and pass once
the PDF renders successfully. Review the resulting PNG and manifest changes in
Git, then commit or revert them. When `CI` is truthy, the matcher instead fails
on changed pixels or rendering settings and on added or removed artifacts.
The manifest records the renderer version and WASM hash as provenance. Renderer
upgrades alone do not fail verification or rewrite matching baselines; the
recorded renderer identifies the engine that originally produced the baseline.
A failure report containing the actual PDF, expected and actual page images,
pixel diffs, and an HTML contact sheet is written under `artifacts/pdf/`.

Set `MONDRIAN_PDF_ARTIFACT_MODE=update` or `verify` to override environment
detection. Matcher options can also select the mode, resolution, background,
annotation rendering, and artifact roots explicitly.

For individual ink proofs, `previewPdfPlates(pdf.compile())` returns a colored `PdfDocument` for each CMYK and named spot plate, preserving knockout and overprint. See [print plate previews](docs/print-plates.md) for options, supported painting, and examples.

For cutting and creasing paths, use typed optional-content groups with separate proof visibility and explicit ink-output selection. See [processing-step layers](docs/processing-steps.md) for the supported ISO 19593-1:2026 subset, reusable Forms, and output guarantees.

For tagged RGB samples, PNG cut-outs and JPEG photographs, `prepareCmykImage()` from `mondrian.pdf/print` converts source pixels using the chosen ICC printing profile while preserving alpha. Embed the prepared data with `pdf.image()`; plate previews then use the same CMYK samples as the delivered PDF. See [images for print](docs/print-images.md) for the complete workflow and rendered proofs. For tagged RGB handoff with process/spot paint, use `rgbImage()` and `prepareRgbImage()`; `preparePdfForPrint()` provides explicit CMYK preparation of parsed mixed-color documents. See [mixed-color printing](docs/mixed-color-print.md) for printing policies and extraction boundaries.

The runner-neutral `mondrian.pdf/testing` submodule exports `renderPdf()`,
`checkPdfArtifact()`, and their associated types for other test runners and
custom workflows:

```ts
import { checkPdfArtifact } from "mondrian.pdf/testing"

const result = await checkPdfArtifact(invoice.serialize(), {
	directory: "test-artifacts/invoice",
	failureDirectory: "artifacts/pdf/invoice",
})
```

## Inspect serialized PDFs

Use the independent readers from `mondrian.pdf/testing` to assert what a PDF
contains, alongside visual artifact tests:

```ts
import { readPdf, readPdfMetadata, readPdfObject } from "mondrian.pdf/testing"

const observed = await readPdf(invoice.serialize())
expect(observed.pages[0]).toMatchObject({ width: 612, height: 792 })
expect(observed.pageFonts[0]).toContainEqual({ text: "I", font: "Helvetica" })

const metadata = await readPdfMetadata(invoice.serialize())
expect(metadata.title).toBe("Invoice")

// A standalone PDF object body; equivalent encodings decode to the same values.
const value = readPdfObject(new TextEncoder().encode("[true 17 2 R <00FF>]"))
expect(value).toEqual([true, { reference: [17, 2] }, { bytes: [0, 255] }])
```

- `readPdf()` returns page sizes, rotation, extracted text, character origins,
  font names, both document IDs, title, and author. Coordinates use PDF page
  space, in points. It rejects files requiring cross-reference repair; this is
  an inspection aid rather than a complete PDF conformance validator.
- `readPdfMetadata()` reads the Info fields, including UTC ISO date strings.
  Absent fields are `undefined`.
- `readPdfObject()` decodes a standalone primitive, array, or dictionary body.
  Names and strings retain their bytes; references retain object and generation
  numbers. Dictionaries are maps keyed by hexadecimal name bytes, preserving
  arbitrary keys without a Unicode conversion. The exported `DecodedPdfObject`
  type describes these values. Streams are outside this reader's scope.

For a nested page tree, compose owned nodes explicitly:

```ts
pdf.setPages(pdf.pages(cover, pdf.pages(chapterOne, chapterTwo)))
```

## Two API layers

### Semantic document builder

`createPdfDocument()` is the recommended API. It provides:

- An owned page tree through `page()`, `pages()`, and `setPages()`
- Document-local handles for fonts, JPEGs, and prepared CMYK images
- Typed, automatically scoped text and graphics operations
- Automatic page resource discovery and naming
- Derived page parents and descendant counts
- Validation before bytes are returned

Because page-tree nodes are owned and resources are referenced by opaque
handles, callers do not manually synchronize `/Parent`, `/Count`, or resource
dictionary names.

`jpeg()` accepts valid baseline, 8-bit grayscale or RGB JPEG bytes. It parses
the frame and table structure and derives width, height, color space, and bit
depth; those redundant values are never caller-supplied. Progressive and CMYK
JPEGs remain available through the low-level stream API.

The semantic builder emits required legacy `/ProcSet` resources for PDF
1.0-1.3. PDF 2.0 documents require 16-byte document IDs, and their fonts must
be fully described through the low-level API; the abbreviated Standard 14 font
dictionaries are intentionally limited to PDF 1.x.

### PDF object builder

`createPdfObjectBuilder()` exposes PDF's object model directly:

- Names, strings, arrays, dictionaries, and streams
- Typed indirect references
- `reserve()` for cyclic graphs
- `add()` for completed indirect objects
- Reachability tracing from `/Root` and `/Info`
- Graph validation before serialization

Use it when implementing a PDF feature that the semantic layer does not yet
model.

```ts
import { writeFile } from "node:fs/promises"
import type {
	PdfCatalogDictionary,
	PdfPageDictionary,
	PdfPagesDictionary,
} from "mondrian.pdf"
import {
	array,
	ascii,
	createPdfObjectBuilder,
	dictionary,
	name,
	serializePdf,
	stream,
} from "mondrian.pdf"

const objects = createPdfObjectBuilder()

// Reserve the page-tree root before its children so both directions can refer
// to one another.
const pages = objects.reserve<PdfPagesDictionary>()

const font = objects.add(
	dictionary({
		Type: name("Font"),
		Subtype: name("Type1"),
		BaseFont: name("Helvetica"),
	}),
)

const contents = objects.add(
	stream({}, ascii("BT\n/F1 12 Tf\n72 720 Td\n(Hello, PDF!) Tj\nET\n")),
)

const page = objects.add(
	dictionary({
		Type: name("Page"),
		Parent: pages.ref,
		MediaBox: array(0, 0, 612, 792),
		Resources: dictionary({
			Font: dictionary({
				F1: font,
			}),
		}),
		Contents: contents,
	}) satisfies PdfPageDictionary,
)

pages.set(
	dictionary({
		Type: name("Pages"),
		Kids: array(page),
		Count: 1,
	}) satisfies PdfPagesDictionary,
)

const root = objects.add(
	dictionary({
		Type: name("Catalog"),
		Pages: pages.ref,
	}) satisfies PdfCatalogDictionary,
)

const document = objects.build({
	version: "1.7",
	root,
})

await writeFile("hello-low-level.pdf", serializePdf(document))
```

`reserve()` makes the page-tree cycle ergonomic without exposing an incomplete
object. A handle may be set exactly once, and references from another builder
are rejected.

String-backed dictionary keys cover normal schema authoring. For truly raw PDF
names, `nameBytes()` preserves arbitrary non-NUL bytes and
`dictionaryEntry()` attaches them without a UTF-8 round trip. Semantic Info
values use `textString()`, `asciiTextString()`, and `dateString()` so text and
date fields cannot be confused with arbitrary PDF byte strings.

## Parsing existing PDFs

`parsePdf(rawPdfText)` reads raw PDF file text into a `PdfDocument`. It also accepts a `Uint8Array`, which is the preferred input when reading a binary file:

```ts
import { readFile } from "node:fs/promises"
import { parsePdf, serializePdf, validatePdf } from "mondrian.pdf"

const document = parsePdf(await readFile("input.pdf"))
console.log(document.version, document.root, document.objects)
const diagnostics = validatePdf(document)
const bytes = serializePdf(document)
```

String input must contain one code unit per original byte, as produced by `Buffer.toString("latin1")`. ASCII PDF text works directly. Do not decode binary PDFs as UTF-8 or with `TextDecoder("latin1")`: those conversions can change bytes and invalidate offsets. Characters above U+00FF are rejected.

The parser reads PDF 1.0–2.0 files with classic cross-reference tables, cross-reference streams, hybrid references, and incremental revisions. It selects the latest live object definitions and expands compressed objects into `document.objects`. Look up objects by their object number and generation; array order is unspecified. Structural streams support Flate, LZW, ASCIIHex, ASCII85, and RunLength filters, including TIFF and PNG prediction for Flate and LZW.

Names and strings preserve their decoded bytes; non-UTF-8 names use `PdfByteName` and dictionary `byteEntries`. Within the public type constraints, either name or string variant may represent equivalent decoded bytes; original literal/hex spelling is not guaranteed. Ordinary stream data and filters remain encoded, and direct or indirect `/Length` entries are consumed because serialization derives lengths. The document preserves existing object numbers and generations, the effective version, catalog and info references, and file identifiers. A direct PDF 2.0 information dictionary is normalized into a new indirect object with a noncolliding reference; its assigned number is unspecified. Object-stream and cross-reference container retention, dictionary prototypes, and full-model equality are implementation details. Inspect document values and follow references instead of depending on complete model snapshots. Validation may report unreachable retained bookkeeping objects.

Parsing reads the object graph without applying Mondrian's authoring validation rules. Use `validatePdf()` separately when preparing a parsed document for serialization. Syntax errors and unsupported structural encodings throw `PdfParseError`, whose `offset` locates the error in the original input (the container offset for errors in compressed objects). Error messages, the choice among multiple detected errors, and the precise location within a malformed construct can change; use the error class and structured fields instead of matching prose. The current parser rejects unsupported encryption, external structural streams, malformed cross-references, integer values outside JavaScript’s safe range, and nesting deeper than 256 levels. Recovery is opt-in; the set of supported encodings can grow.

AES-256 Standard security handlers with `V=5` and `R=5` or `R=6` are supported, including AESV3 and Identity default crypt filters, embedded-file filters, and unencrypted metadata. The parser tries the empty password by default; pass `{ password: "reader-password" }` for an ASCII user or owner password. Supply non-ASCII passwords as prepared UTF-8 `Uint8Array` bytes, applying SASLprep first for revision 6. Password bytes are truncated to 127 bytes as required by these handlers. Incorrect passwords and inconsistent encrypted permission records throw `PdfParseError`. RC4, AES-128, public-key handlers, and explicit stream `/Crypt` filters are not supported.

The returned graph contains decrypted strings and encoded stream data, with the encryption dictionary removed. Serializing it writes an **unencrypted** PDF and does not retain password restrictions. Full serialization also does not preserve digital signatures, incremental revision history, or linearization, even when the rendered pages match.

Validation resolves indirect page content arrays and Info values, and decodes UTF-16BE and PDF 2.0 UTF-8 dates before checking their syntax. For historic files with nonstandard Info dates, pass `{ preserveInvalidDates: true }` to both `validatePdf(document, options)` and `serializePdf(document, options)`. This keeps the original date bytes and reports the invalid syntax as a warning. Other validation errors, including malformed string encodings, remain errors. The default stays strict.

For files prefixed with non-PDF text, `parsePdf(input, { recover: true, onWarning })` can locate a header within the first 1,024 bytes. Recovery interprets cross-reference offsets relative to that header and treats zero-offset in-use entries in the final cross-reference map as free entries. It does not scan for replacement objects or invent missing required objects. The optional callback receives a `PdfParseWarning` describing each recovery, including affected object numbers, with offsets in the original input; error offsets also remain relative to the original input.

`parsePdf(input, options)` limits each structural decoding output to 8 MiB and cumulative structural decoding to 32 MiB by default. Set `maxDecodedStreamBytes` and `maxTotalDecodedBytes` to non-negative safe integers to change these limits. Every intermediate filter and predictor output counts toward the cumulative limit, as do unfiltered structural streams and decrypted object-stream bytes. Decoding stops with `PdfParseError` when a limit is exceeded; Flate is processed in bounded chunks, and other decoders check before growing their output. These are decoded-byte limits, not a bound on the complete input or object graph memory.

Reserializing rebuilds the file layout and cross-reference table. It does not preserve revision history, signature validity, or additional trailer fields outside the `PdfDocument` model. Repeated serialization of the same model is deterministic within a release; matching the original file's bytes or retaining the same serialization layout across releases is not guaranteed.

## Derived fields

Do not supply values that depend on the final graph or byte layout.

The semantic layer derives:

- Page and page-tree `/Parent`
- Page-tree `/Count`
- Content resource names and resource dictionaries

Serialization derives:

- Stream `/Length`
- Cross-reference offsets
- Trailer `/Size`
- `startxref`

The low-level `stream()` constructor therefore rejects an explicit `Length`
entry.

## Validation

Both builders validate their output, and `serializePdf()` validates again
before writing bytes. Validation covers malformed direct objects, missing or
foreign references, page-tree cycles and reuse, incorrect parents and counts,
and invalid roots.

Validation failures throw `PdfValidationError`, whose `diagnostics` property
contains stable codes, paths, messages, and related locations.

For inspection or interchange, the underlying `PdfDocument` data format and
`validatePdf()` are also exported. Constructing that representation manually
is possible, but `createPdfObjectBuilder()` is the safer low-level entry point.

## License

Mondrian is licensed under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/). The MPL is permissive about use and
integration: you may use Mondrian for any purpose, including in commercial or
proprietary software, and combine it with code under other licenses. New files
may remain under terms of your choice.

If you distribute modifications to Mondrian's MPL-covered files, you must make
the source for those files available under MPL 2.0. Private and internal
modifications do not need to be published. This is file-level sharing, not
whole-program copyleft. See [Mozilla's official MPL 2.0 FAQ](https://www.mozilla.org/MPL/2.0/FAQ/) for details.

## Process and named spot colors

Use typed gray/RGB/CMYK and Separation paint in graphics, live text, or cached
object-builder content. See the [color API and migration guide](docs/print-colors.md)
and [executable examples](examples/print-colors.ts) for units, resource binding,
overprint, and supported transparency boundaries.
