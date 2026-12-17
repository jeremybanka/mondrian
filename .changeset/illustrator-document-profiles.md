---
"mondrian.pdf": patch
---

Assign a native Illustrator ICC profile with `documentProfile` on `withIllustratorEditing`, `compileIllustratorPdf` and `compileIllustratorPdfAsync`. Assignment preserves process numbers, named spot tints and overprint. The native profile stays unassigned by default.

`prepareCmykImage` now also accepts decoded, ICC-tagged RGB samples. Convert individual rasters explicitly before placing them in CMYK artwork, preserving straight alpha and leaving the surrounding artwork unchanged.
