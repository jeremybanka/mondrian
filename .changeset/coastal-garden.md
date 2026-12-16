---
"mondrian.pdf": patch
---

Declare named layers directly in `pdf.page({ mediaBox, layers })`. Mondrian derives their stacking order, shared visibility across pages and PDF resources.

Add the optional `mondrian.pdf/illustrator` entry point. Use `artworkFromPdf` to convert supported Mondrian builders and PDF documents into artwork, or describe artboards, layers, groups, paths and text directly. Export the artwork as an editable Illustrator script or a layered PDF. Illustrator paragraphs can reflow or retain hard returns in a single text frame. The experimental `compileIllustratorPdf` export also generates single-artboard PDFs that open directly in Illustrator with editable layers, RGB paths, Arial point labels and reflowing area text. The PDF graphics builder now supports cubic Bézier curves, line caps and optional even-odd filling for compound paths.
