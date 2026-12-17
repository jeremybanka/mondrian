---
"mondrian.pdf": patch
---

Align area text with `align: "left" | "center" | "right"` on a PDF text frame or Illustrator `areaText` item. The public PDF positions each supplied line independently and Illustrator retains paragraph alignment when the frame reflows. Left remains the default.

Use U+200B in area text to allow a break without adding a visible glyph or width to the public PDF. Illustrator retains the opportunity in the editable story, including after a literal hyphen.

Use `await loadIllustratorFont(bytes)` with an artwork export’s `fonts` mapping to embed searchable static TrueType or OpenType CFF subsets. PDF viewers use the supplied faces and advances for each reference line. Illustrator retains live text with the original PostScript names and needs those fonts installed. Explicit standard PDF substitutes remain available.
