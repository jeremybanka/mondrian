---
"mondrian.pdf": patch
---

Declare named layers directly in `pdf.page({ mediaBox, layers })`. Mondrian derives stacking order, shared visibility across pages and PDF resources. Author labels and explicit lines with `pdf.text(options)`, draw painted shapes with `pdf.path` and `pdf.rectangle`, group content with `pdf.group`, and position images with `pdf.placeImage`. Transforms accept scale, rotation and translation alongside the existing matrix form.

Add the optional `mondrian.pdf/illustrator` entry point. Call `await withIllustratorEditing(pdf)` on a supported single-page builder or PDF document to add editable Illustrator layers, paths and text while preserving the original public PDF page. This experimental export rejects unsupported content and existing Illustrator data. Pass the live builder for named items and declared reflowing frames, or provide known frame geometry for multiline PDF text.

Use `artworkFromPdf` to convert supported Mondrian builders and PDF documents into artwork, or describe artboards, layers, groups, paths and text directly. Converting a live builder preserves names, logical groups and explicit text frames. Export the artwork as an editable Illustrator script or a layered PDF. Illustrator paragraphs can reflow or retain hard returns in a single text frame. The experimental `compileIllustratorPdfAsync` export generates single-artboard PDFs that open directly in Illustrator with editable layers, RGB paths, Arial point labels and reflowing area text. Browsers load the WebAssembly Zstandard encoder on the first editable PDF export. Node.js uses native compression and also offers synchronous `compileIllustratorPdf`. The PDF graphics builder now supports cubic Bézier curves, line caps and optional even-odd filling for compound paths.
