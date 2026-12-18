# mondrian.pdf

## 0.2.1

### Patch Changes

- 52212f4: Center and right-align tracked area text in PDF pages exported from Illustrator artwork using only the spacing between glyphs. A single glyph now stays in place when tracking changes. Editable Illustrator tracking is unchanged.

## 0.2.0

### Minor Changes

- 9b61409: Align area text with `align: "left" | "center" | "right"` on a PDF text frame or Illustrator `areaText` item. The public PDF positions each supplied line independently and Illustrator retains paragraph alignment when the frame reflows. Left remains the default.

  Use U+200B in area text to allow a break without adding a visible glyph or width to the public PDF. Illustrator retains the opportunity in the editable story, including after a literal hyphen.

  Use `await loadIllustratorFont(bytes)` with an artwork export’s `fonts` mapping to embed searchable static TrueType or OpenType CFF subsets. PDF viewers use the supplied faces and advances for each reference line. Illustrator retains live text with the original PostScript names and needs those fonts installed. Explicit standard PDF substitutes remain available.

  Clip a group to closed straight or cubic paths with `clip: { closed: true, points, subpaths, fillRule }` on `pdf.group()` and Illustrator artwork. Both winding rules work, and the mask, paths, live text and images remain separate in editable PDFs. The existing Illustrator matrix shorthand still works.

  When reading `ArtworkItem` groups, narrow a defined `clip` with `"points" in clip` before treating it as a vector path or destructuring the other case as a matrix. The PDF reader can now return one clipping group with multiple children sharing the same mask.

## 0.1.19

### Patch Changes

- 391a0ec: Assign a native Illustrator ICC profile with `documentProfile` on `withIllustratorEditing`, `compileIllustratorPdf` and `compileIllustratorPdfAsync`. Assignment preserves process numbers, named spot tints and overprint. The native profile stays unassigned by default.

  `prepareCmykImage` now also accepts decoded, ICC-tagged RGB samples. Convert individual rasters explicitly before placing them in CMYK artwork, preserving straight alpha and leaving the surrounding artwork unchanged.

## 0.1.18

### Patch Changes

- 4350075: Pass a `fonts` mapping to `compileIllustratorPdf` or `compileIllustratorPdfAsync` to keep custom PostScript names in live Illustrator text while choosing standard substitutes for the public PDF page. The mapping supports point text, area text and individual style runs. Install the original fonts in Illustrator and check for differences in spacing and line breaks.

## 0.1.17

### Patch Changes

- c197eea: Declare named layers directly in `pdf.page({ mediaBox, layers })`. Mondrian derives stacking order, shared visibility across pages and PDF resources. Author filled or stroked labels and explicit lines with `pdf.text(options)`, draw painted shapes with `pdf.path` and `pdf.rectangle`, group content with `pdf.group`, and position images with `pdf.placeImage`. Transforms accept scale, rotation and translation alongside the existing matrix form.

  Add the optional `mondrian.pdf/illustrator` entry point. Call `await withIllustratorEditing(pdf)` on a supported builder or PDF document to add editable Illustrator layers, groups, paths, images and text while preserving the original public PDF pages. This experimental export rejects unsupported content and existing Illustrator data. Pass the live builder for named items and declared text frames, or provide known frame geometry for multiline PDF text. Editable PDFs include artboard-relative coordinates and a saved opening view centered on the artboard layout.

  Use `artworkFromPdf` to convert supported Mondrian builders and PDF documents into artwork, or describe artboards, layers, groups, paths and text directly. Converting a live builder preserves names, logical groups and explicit text frames. Export the artwork as an editable Illustrator script or a layered PDF. Illustrator paragraphs can reflow or retain hard returns in a single text frame with an explicit first baseline and a shared paragraph style. The experimental `compileIllustratorPdfAsync` export generates PDFs with one artboard per page that open directly in Illustrator with editable layers including visibility and locks, nested groups, rectangular clipping masks, repeated object names, RGB or CMYK process paths, grayscale, linear CMYK or RGB spot tints, mode 1 path overprint and compound paths with shared fill and stroke, styled point labels and fixed or reflowing area text in Arial, Times New Roman and Courier New variants. Editable PDF output embeds baseline JPEG and eight-bit RGB and CMYK images with optional straight alpha. Live text supports solid strokes with selectable caps, rotation, uniform scaling, horizontal character scaling, linear CMYK and RGB spot alternates, and independent mode 1 fill and stroke overprint on CMYK and spot inks, including individual character runs. The PDF text callback also accepts line widths and caps. Text also supports mixed styles, affine transforms and representable character and word spacing. Browsers load the WebAssembly Zstandard encoder on the first editable PDF export. Node.js uses native compression and also offers synchronous `compileIllustratorPdf`. The PDF graphics builder now supports cubic Bézier curves, line caps and optional even-odd filling for compound paths.

## 0.1.16

### Patch Changes

- e45481e: Skip diagnostic canvas allocation and PNG encoding for PDF artifact pages with identical dimensions and decoded RGBA pixels, reducing CPU and memory use during successful comparisons while preserving exact pixel matching and mismatch diagnostics.

## 0.1.15

### Patch Changes

- 7385511: Add document-owned optional content groups with typed Structural/Cutting and Structural/Creasing processing-step metadata, scoped content membership, default visibility configuration, reusable Forms, and transformed content placement. Add explicit proof selection and independent ink-output rules shared by plate previews and coverage rendering, preserving printable spots while excluded technical paths contribute no ink or knockout. Validate the supported vector and optional-content subset with actionable diagnostics.

## 0.1.14

### Patch Changes

- 2627539: Upgrade the bundled PDF guide and inspector to atom.io 0.54.0 with the standalone React bindings.

## 0.1.13

### Patch Changes

- 05bc1ca: Make the PDF inspector easier to learn from with selectable drawing instructions, explanations and resource links, a persistent page preview with direct image-placement outlines, and palette links that open and highlight the corresponding decoded instruction. Add a page walkthrough and clearer page-tree field explanations, accept displayed object references and resource names in search, and distinguish structural findings, parser recovery, and preview capability limits.

## 0.1.12

### Patch Changes

- 43b7ef8: Add a read-only PDF inspector to the bundled application with drag-and-drop import, worker-based parsing, a scrollable object stream, reference navigation, contextual field explanations, structural diagnostics, and original-file downloads. Inspect palette usage, embedded bitmaps and ICC profiles, original pages, and supported CMYK/spot ink plates through bounded, in-memory preview sessions.

  Expose browser-safe graph indexing, supported stream decoding, and content-operation inspection through `mondrian.pdf/inspect`. Add selective page rendering, passwords, and bitmap-allocation limits to the rendering API. Unsupported decoding and plate semantics are reported without hiding the parsed graph or changing the input document.

## 0.1.11

### Patch Changes

- 7cd83f5: Ship the interactive PDF field guide with the package and add the `mondrian` command to serve it locally. The bundled application includes its browser assets and chapter routing, works from any working directory, and accepts `--host` and `--port` options without requiring Vite at runtime.

## 0.1.10

### Patch Changes

- 29dcb79: Support tagged RGB raster authoring with explicit source ICC profiles, straight alpha, document blending intent, and profile-qualified RGB spot alternates. Add explicit PDF preparation for a caller-selected CMYK printing condition, with rendering-intent, gray, process-number, spot-preservation, and destination-blending policies plus a reproducible conversion report. Preserve live text, vectors, image dimensions and alpha, K-only process paint, and named inks. Resolve vector/text conversion using the rendering intent active at painting, including reused colors and scoped/inherited state, and preserve ordinary opacity settings such as explicit `AIS: false`.

  Extract established ICCBased CMYK channels and baseline CMYK JPEG samples without destination conversion. Support bounded image predictors/default DecodeParms, normalized Decode ranges, and opt-in gray-to-black plate interpretation.

  Reuse equivalent Form preparations while preserving inherited paint and page-resource context, with configurable aggregate Form context and program-byte limits.

  Validate effective CMYK page blending profile associations against the requested preparation policy, including DeviceCMYK groups interpreted by a declared OutputIntent or caller-supplied process source profile.

## 0.1.9

### Patch Changes

- b74d735: Export `PdfGrayColor`, `PdfRgbColor`, `PdfCmykColor`, and `PdfSeparationColor` individually while retaining them in the `PdfColor` union. The `gray()`, `rgb()`, `cmyk()`, and `spot()` helpers now return their specific color types, allowing callers to use space-specific components and tint values without narrowing a union.

## 0.1.8

### Patch Changes

- 11e0844: Preserve ordinary marked content in plate previews, including `ActualText`, nested tags, marked points, and inline or named property dictionaries on pages and Forms. Validate marked-content and text-object boundaries while continuing to reject unsupported optional-content painting.
- a0b050f: Add `renderPdfPlateCoverage()` to `mondrian.pdf/testing` for numeric ink evidence from a `PdfDocument`, including parsed delivered PDFs. Return grayscale PNGs and one-byte inverse-coverage samples for each plate and page, with paper white, full ink black, resolution, and renderer provenance. Coverage comes from process samples and spot tints before display color conversion, retaining supported opacity, cut-out alpha, clipping, knockout, and overprint.
- 84e150b: Add `prepareCmykImage()` in `mondrian.pdf/print` to convert PNG and JPEG images using explicit ICC printing profiles and bounded image decoding while preserving straight color samples and per-pixel transparency. Embed the prepared CMYK samples and alpha through `pdf.image()` with a matching document output intent.

  Preview the delivered image samples on colored CMYK and spot plates, preserving transparent cut-out edges, knockout, and overprint while reusing shared image masks within each preview. Includes an example and rendered proofs for a transparent photographic PNG over process and spot inks.

## 0.1.7

### Patch Changes

- de7aee3: Add `parsePdf()` to read raw PDF byte strings or `Uint8Array` inputs into `PdfDocument`, preserving object identities, decoded name and string bytes, encoded streams, metadata, and file identifiers. Support classic and streamed cross-references, hybrid files, incremental revisions, and compressed objects.

  Support AES-256 Standard encryption (revisions 5 and 6) with empty, user, or owner passwords supplied as ASCII strings or prepared UTF-8 bytes. Parsed documents serialize as unencrypted PDFs; full rewriting does not preserve password restrictions, digital signatures, incremental history, or linearization.

  Provide `PdfParseError` with byte offsets, configurable structural decoding limits, and opt-in recovery through `recover` and `onWarning`. Strict parsing remains the default.
- de7aee3: Accept indirect page content arrays and indirect Info values during validation and serialization, checking their resolved values while retaining the original references.

  Validate UTF-16BE and PDF 2.0 UTF-8 date strings after decoding their text, preserving their original bytes and checking encoding, PDF version, and calendar validity.

  Add the explicit `preserveInvalidDates` option to `validatePdf()` and `serializePdf()` for retaining nonstandard imported Info date strings unchanged. Invalid date syntax becomes a warning with this option; invalid encodings and other structural errors still block serialization.

## 0.1.6

### Patch Changes

- 754828d: Support Vitest 5 in `mondrian.pdf/vitest` while retaining Vitest 4 compatibility, with a peer dependency range of `^4.1.3 || ^5.0.0`. The PDF artifact matcher keeps its existing arguments and asynchronous `Promise<void>` return type; existing test calls do not need to change.

## 0.1.5

### Patch Changes

- 1e30b90: Add `previewPdfPlates(document, { permitColors })` to `mondrian.pdf/testing` to discover CMYK and named spot plates and return an independent, ink-colored `PdfDocument` for each. Previews preserve vector paths, live text and positioning, Forms, knockout, overprint, and constant opacity with Normal blending, excluding combined fill/stroke operations with unequal opacities and transparent overprinting text with text knockout enabled. Equivalent definitions of the same spot ink are accepted; conflicting definitions fail. Discovery rejects forbidden color spaces and unsupported painting before creating previews; permitted colors default to CMYK and spots.

## 0.1.4

### Patch Changes

- bdd8ee8: Treat renderer metadata as provenance in PDF visual artifacts, so PDFium upgrades
  with identical pixels and rendering settings pass without rewriting baselines.
  Report the installed PDFium version instead of a hardcoded version.

## 0.1.3

### Patch Changes

- 8610a83: Restore browser bundling of the core entrypoint by replacing Node-only color-content compression with browser-compatible synchronous zlib compression. Preserve the existing `compressColorContent` API and bound resource requirements.

## 0.1.2

### Patch Changes

- 38ed899: Add shared typed gray, RGB, CMYK, and named Separation paint APIs for graphics, live text, and object-builder content. Validate normalized channels, exponential tint transforms, ink conflicts, version requirements, and explicit opaque overprint/knockout states. Bind immutable cached color fragments into fresh document resources. Add text rendering modes, conformance proofs, and migration examples; document the supported print-color boundaries. Preserve explicit resource requirements through compression, Form construction, and document cloning, including validation of nested Form scopes. Compare resource references by object number and generation, and derive color-resource version requirements from emitted dictionaries so manual copies retain validation.
- 07c74a8: Add npm version, runtime dependency count, and coverage badges to the package README.

## 0.1.1

### Patch Changes

- d6dbed4: Expose PDF document, metadata, and object inspection through `mondrian.pdf/testing`.

## 0.1.0

### Minor Changes

- 2c05746: Add Vitest coverage reporting and PDF visual artifact testing through the new
  `mondrian.pdf/testing` and `mondrian.pdf/vitest` entry points. Visual artifacts
  use a pinned PDFium WebAssembly renderer for exact, platform-independent pixels.
