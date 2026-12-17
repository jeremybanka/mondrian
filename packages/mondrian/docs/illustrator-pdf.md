# Editable Illustrator PDF verification

**Desktop checks used Illustrator on macOS.** The profile checks below used Illustrator 2027. The earlier editing and viewport tests used 31.0.1. The tests below distinguish what a person could edit in Illustrator from what automated checks established about the PDF and its embedded artwork.

- `withIllustratorEditing(pdf)` retains the public page of a supported Mondrian builder or PDF document and adds native Illustrator artwork to the page’s `PieceInfo`. The parsed PDF and live builder examples each passed one preserving PDF save and reopen.
- `compileIllustratorPdfAsync(artwork)` and the synchronous Node.js `compileIllustratorPdf(artwork)` generate both representations from an artwork description. The Coastal Garden example passed three successive PDF saves and three successive PDF-compatible AI saves in separate runs.

See the [export guide](../README.md#create-editable-illustrator-artwork) for supported inputs and restrictions.

## Builder coverage and boundaries

The table covers the semantic PDF builder and its text, graphics and color callbacks. A mapped method can have unsupported arguments or interactions. This inventory does not measure the percentage of files that will open correctly in Illustrator.

| Builder input                                                                             | Editable representation                                                     | Limits and desktop evidence needed                                                                                                                                                       |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page`, `pages`, `setPages`                                                               | One artboard per leaf in page order                                         | Page tree nesting is PDF bookkeeping. M90 tests unequal artboards and one shared layer.                                                                                                  |
| Page layers, `optionalContentGroup`, `optionalContent`, `setOptionalContentConfiguration` | Flat layers with initial visibility                                         | Reject conflicting stacking order, processing steps and unsupported usage rules. A PDF viewer visibility lock is different from an Illustrator artwork lock. M87 tests the artwork lock. |
| `group`, `form`, `transform`, `concatMatrix`                                              | Nested groups, independently editable instances and transformed coordinates | Form bounds and closed vector masks can become clipping groups. Groups cannot span layers. See M87, M94 and M179–M181.                                                                   |
| `path`, `rectangle`, `graphics`, path construction, fill, stroke, caps and widths         | Bézier and compound paths with shared paint                                 | Reject device hairlines and nonuniform or sheared strokes. M86 tested two closed rectangular contours with fill and stroke.                                                              |
| Process and spot fill and stroke, `paintState`                                            | One process model plus gray and supported named tints                       | M91 covers paths. M110–M114 and M118–M130 cover live text, linear CMYK/RGB spot alternates and mode 1 overprint. M122–M123 are ordinary PDF controls.                                    |
| `standardFont`, `text`, font selection, positioning, `show`, leading and line advances    | Installed fonts, point text and single-story area frames                    | Twelve standard WinAnsi faces. No Symbol, ZapfDingbats or custom encodings. Parsed multiline text needs caller intent. Only fixed flow preserves blank paragraphs. Check M88 and M89.    |
| Text rendering mode, character and word spacing, horizontal scale and rise                | Character runs in a live story                                              | Tracking must use whole thousandths of an em. M88 covers selected styles. M118–M121 cover widths and runs, M134–M137 cover transforms and caps, and M160–M163 cover first entry.         |
| `jpeg`, `image`, `rgbImage`, `placeImage`, `drawImage`                                    | Embedded raster samples under each placement transform                      | Baseline gray/RGB JPEG and supported eight-bit sample planes. Check M92 and M93. CMYK samples, profile interpretation and intent restrictions have no desktop verification here.         |

`compile` and `serialize` remain PDF operations. Augmentation retains the public PDF objects including metadata and image resources. The editable representation does not replicate every PDF concept. Passing a compiled or parsed document also loses the builder’s logical names, grouping and frame declarations.

### Remaining builder limits

- **Text.** Symbol and ZapfDingbats need separate encoding support. The exporter requires installed matching faces, valid WinAnsi text (plus U+200B in area frames), representable tracking and positive frame geometry. Reflow uses installed metrics and may overset. Blank paragraphs need fixed flow. Check first text entry and reflow on the target Illustrator version. Live text strokes need solid, positive widths representable at five decimals, default joins and default miter limits. Use horizontal character scaling for width changes. Nonuniform and sheared stroke matrices are rejected. Parsed multiline text needs explicit frame intent.
- **Color.** The PDF builder can describe mode 0 overprint, nonlinear or non-paper tint transforms, gray and ICC-qualified RGB spot alternates, and mixtures of process models. The editable target has no verified faithful mapping for them. Active overprinting requires mode 1 and CMYK or spot paint. See [document profiles](#document-profiles) for assignment checks. Printed appearance is unverified.
- **Geometry and layers.** Limits include the 16,382 pt canvas, device hairlines, nonuniform or sheared strokes, processing-step groups, incompatible layer orders and groups crossing layer boundaries. Form instances expand independently. The editable document does not preserve a shared Form definition or PDF page-tree hierarchy. PDF visibility locks and Illustrator artwork locks have different semantics.
- **Images.** The exporter uses embedded samples and supports a single compatible RGB source profile or CMYK destination. Explicit per-image rendering intents, incompatible profiles and more than 256 MiB of expanded native image samples are rejected. The [prepared raster proof](#document-profiles) covers one explicit conversion.
- **Document scope.** PDF metadata and IDs stay on the public side. Editing requires PDF 1.3 or later. Signed or interactive-form documents, pages with annotations, existing Illustrator data and arbitrary object-builder operators are outside this authoring target. JSX has a separate, narrower feature set. Windows, other Illustrator releases and exhaustive combinations remain unverified.

## Area alignment and optional breaks

[Issue #409](https://github.com/jeremybanka/mondrian/issues/409) uses a 200 × 100 pt artboard, one 60 × 44 pt frame, 12 pt type and 16 pt leading. The [authoring example](../README.md#align-an-editable-paragraph-and-allow-a-break) shows how to supply a narrower two-line reference while keeping the same editable story.

### Illustrator-authored controls

T102–T105 were authored in Illustrator 31.0.1 on macOS and saved as preserving PDF 1.5 files. The decoded confining path has its top left at (19.90799, 15.85714) pt measured from the artboard top left, with a 60 × 44 pt frame. The public baselines are at Y 70.1431 pt from the bottom. T102 left, T103 center and T104 right set field 0 in the paragraph run’s field 5 dictionary to 0, 2 and 1 respectively. Their public X origins are 19.9082, 20.2305 and 20.5527 pt. The frame itself stays in place.

T105 has the centered setting and the same public origin as T103. Its decoded UTF-16 story is `well-\u200bknown\r`, with bytes `00 2D 20 0B 00 6B` at the boundary. Both paragraph and character lengths increase from 11 to 12 including the final return. Illustrator’s public page uses adjusted word spacing and a positioned text array. Mondrian omits U+200B from the drawn text after slicing the source runs. These are file observations. The controls were not separately tested after reopening.

### Generated proofs

After building, run `node packages/mondrian/examples/illustrator-paragraphs.ts <directory>` with an existing directory. The proofs use no specimen data. The first, second and fourth use the artwork API. The third uses the live PDF builder and `withIllustratorEditing`.

All four opened without observed warnings in Illustrator 31.0.1 on macOS. The originals were preserved.

| Proof          | Desktop observation                                                                                                                                                                                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M173 alignment | Three two-line “Coastal / light” frames appeared left, center and right aligned. Dragging the middle frame’s right edge wider centered one line in the widened frame. Narrowing restored two centered lines. The guide stayed fixed.                                                                             |
| M174 break     | Both single-line words appeared identical with one hyphen and no visible gap. Entering the right story, which contains U+200B, showed a caret without a warning or layout change.                                                                                                                                |
| M175 narrow    | The centered 44 pt frame showed “well- / known”. Widening to about 80 pt produced one centered word. Returning to about 44 pt restored two centered lines. A separate Acrobat 6 / PDF 1.5 copy with Preserve Illustrator Editing enabled reopened without an observed warning and repeated the reflow both ways. |
| M176 runs      | Black regular “well-” and teal bold “known” appeared in one frame. The first k showed Arial Bold 12 pt and teal fill. Inserting X after kn produced teal bold “knXown” and kept the line centered.                                                                                                               |

Automated checks compare public page commands for plain and marked words across all twelve standard WinAnsi faces, verify individual glyph advances, inspect native alignment, source characters and style boundaries, and compare four reviewed PDFium renders. The public PDF uses supplied lines. Illustrator chooses its own breaks with installed fonts. The M175 resave check establishes observed behavior, without a byte comparison of the resave. Other fonts, fixed-flow alignment, transformed alignment, JSX host behavior, other Illustrator versions and Windows lack desktop verification for these cases.

## Document profiles

`documentProfile` assigns ICC bytes to native artwork. It is independent of the PDF output intent and image source profiles. Omission writes no Illustrator profile record. Assignment requires matching process models and byte-identical profiles where the PDF already declares a destination or tagged RGB data. A gray-only or spot-only document with no specified process space can take its model from the assignment.

### Automated and file checks

The writer places the original ICC bytes in the native document’s `/NotRecorded` dictionary using `AI12 Document Profile Size` and `AI12 Document Profile Data`. An independent comparison reproduced the ASCII85 encoding of the Illustrator-saved M67 P2 RGB record byte for byte, including the 80-source-byte row boundaries. The synthetic coated and uncoated examples from [#403](https://github.com/jeremybanka/mondrian/issues/403) reproduced their original output with assignment omitted. With assignment enabled, each decoded profile matched its respective PDF destination. Removing just the profile records recovered the same 2,822-byte native artwork in both cases.

Run `node packages/mondrian/examples/illustrator-profiles.ts <directory>` after building. The directory must already exist. An optional next argument supplies another CMYK profile and produces `custom-assigned.pdf`. No external profiles are needed for the automated suite.

| Proof            | Native profile    | Check                                                                                                                                                                   |
| ---------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M166 output only | None              | Public CRPC6 output intent alone                                                                                                                                        |
| M167 assigned    | CGATS21_CRPC6.icc | Same swatches and public profile as M166                                                                                                                                |
| M168 RGB         | uRGB              | One tagged RGB pixel with a matching RGB blending space                                                                                                                 |
| M169 CRPC3       | CGATS21_CRPC3.icc | M167 with both profiles replaced by the unmodified [ICC registry CRPC3 profile](https://registry.color.org/profile-registry/CGATS21_CRPC3), using the optional argument |
| M172 prepared    | CGATS21_CRPC6.icc | M167 plus a separate converted CMYK image on Raster                                                                                                                     |

The public CMYK proof has three swatches in order. The first uses 20/40/60/10 process ink. The second and third use one TestInk separation at 25% and 100% with a linear 0/100/50/0 alternate. Only the solid has fill overprint enabled, in mode 1. Automated checks inspect the public operators and rendered plate samples, decompress the private blocks and compare native paint instructions. M166 and M167 have identical PDFium pixels. M172 converts a tagged RGB pixel (16, 136, 149) to CMYK bytes (200, 44, 74, 44) using relative colorimetric intent with black point compensation. It keeps the swatches and image independently represented.

### Illustrator 2027 on macOS

M166–M169 opened directly without opening or recovery warnings. The settings were North America General Purpose 2, CMYK Preserve Numbers (Ignore Linked Profiles), RGB Preserve Embedded Profiles, working spaces U.S. Web Coated (SWOP) v2 and sRGB, and missing-profile and mismatch prompts off.

M166 showed **Don’t Color Manage**. M167, M168 and M169 selected **Profile** in **Edit → Assign Profile**, but the dropdown displayed the working space. **Save Adobe PDF → Output** distinguished the document profile from the working space and showed Document CMYK CGATS21_CRPC6.icc, Document RGB uRGB and Document CMYK CGATS21_CRPC3.icc respectively.

M167 was saved separately with Preserve Illustrator Editing Capabilities, No Conversion and Include All Profiles. Reopening retained the assignment and Document CMYK CGATS21_CRPC6.icc. The reported saved ICC payload matched all 3,462,316 bytes (SHA-256 `4ea462ebcc80e2376ebf4a72bd118d1ba92c638edcd718e3c051c3a185586063`). Inspection of the saved public content and decoded native data confirmed the process numbers, single named ink, alternate, both tints and overprint settings. These initial ink checks were structural.

**M167 manual supplement, Illustrator 31.0.1 on macOS.** The tester independently reopened `M167-assigned.pdf` and the existing `M167-preserving.pdf` without opening warnings. The Color and Attributes panels showed identical readings in both files.

| Patch   | Color           | Overprint Fill |
| ------- | --------------- | -------------- |
| Process | C20 M40 Y60 K10 | Off            |
| Quarter | TestInk 25%     | Off            |
| Solid   | TestInk 100%    | On             |

The three patches looked the same by eye across the two files. The tester closed both without saving. This check included no print or colorimetric measurements. The M166 and M168 profile observations, M167 save settings and profile verification come from the earlier run and were not repeated.

Both original synthetic FOGRA controls were unmanaged. With assignment enabled, **Edit → Assign Profile** selected **Profile** and directly named Coated FOGRA39 (ISO 12647-2:2004) and Uncoated FOGRA29 (ISO 12647-2:2004) respectively.

M172 opened without a warning, with **Profile** selected and Document CMYK CGATS21_CRPC6.icc in the PDF Output panel. A separate preserving save with No Conversion and Include All Profiles reopened with the same document profile, all four squares and both Raster and Inks visible. Reported inspection of the saved file found matching ICC bytes and the exact pixel `C8 2C 4A 2C` in both representations. Illustrator wrote the public image with `/ICCBased` and `/Intent /RelativeColorimetric`. The saved native artwork retained the 20/40/60/10 process fill, both TestInk tints and overprint on the solid only. This checks preservation of an explicitly converted pixel, without establishing general support for importing Illustrator’s resaved image dictionaries.

### Desktop check procedure

Open each file directly. Record the Illustrator version, color policies and any mismatch dialog. Inspect **Edit → Assign Profile** and cancel without assigning anything. Confirm the document profile label separately in **Save Adobe PDF → Output** and cancel. Select each swatch and check Color, Swatches and Attributes. Confirm the document model, single named spot, both tints and Overprint Fill. In M172, hide Raster and check that only the fourth square disappears. For each assigned CMYK proof, move a path, save a separate PDF with **Preserve Illustrator Editing Capabilities** and profile inclusion enabled, close and reopen. Repeat the checks and inspect the saved PDF’s output intent and separations independently. Record any conversion or profile omission by the save preset separately.

M168, M169 and both FOGRA assignments were checked on open only. The M167 and M172 preserving saves establish the reported profile and artwork checks without a deliberate pre-save edit. File inspection alone cannot establish application behavior. Windows, other releases and color policies, printed color accuracy and exhaustive combinations remain unverified.

### Preparing mixed inputs

`prepareCmykImage` converts a tagged RGB raster before placement, leaving vector artwork and layers alone. The vector-only test explicitly selects visible optional content, then calls `preparePdfForPrint` with an sRGB assumption for untagged RGB, destination blending, preserved spots and preserved process numbers before `withIllustratorEditing`. Selecting optional content resolves layer visibility and loses the original layer structure. Use this path only if that trade-off is acceptable and the prepared operators are supported. Prepared PDF images can carry an explicit `/Intent` that the editable importer rejects. Prefer converting the individual raster before authoring when you need an editable image. Direct mixed process models, ICC-qualified RGB spot alternates, nonlinear tints and active overprint mode 0 still fail explicitly.

## Vector clipping groups

Build the package, then run `node packages/mondrian/examples/illustrator-vector-clips.ts <directory>` with an existing empty directory. M179 and M180 compile from artwork. M181 uses a transformed `pdf.group` and `withIllustratorEditing`. The ordinary page scopes one unpainted `W n` or `W* n` around all children. Illustrator consumes an unpainted mask last in the group. Compound masks use `*u … *U` with `h W n` on each contour. The exporter preserves the contour order and selects `0 XR` or `1 XR` explicitly. It does not need an Illustrator template.

### Illustrator-authored references

Both supplied PDFs passed qpdf and Mondrian validation. Each is PDF 1.5, 160 × 120 pt, with a Masks layer and three native data blocks. Only the following synthetic measurements and hashes are tracked.

- The child is a full-artboard rectangle. Native RGB operands are `0 0.466666666666667 0.8 Xa` after four legacy operands, corresponding to #0077CC. Public DeviceRGB is `0 0.467 0.8 rg`, with normal blending, full opacity and overprints off.
- Both native masks trace the **same** vertices. In Illustrator’s native Y-up coordinates relative to the top left, the outer path runs (140, −20) → (20, −20) → (20, −100) → (140, −100) and back. The inner runs (100, −40) → (60, −40) → (60, −80) → (100, −80) and back. Signed areas are +9,600 and +1,600 pt². Live rectangle metadata has different Clockwise flags for the two parts, so use the actual segments to determine winding.
- **T106-clip-evenodd.pdf** (`77a5caacad13cd7aaab0d0d577b998e6a29f343ab22f4a09bc2a2952d1964bf7`) sets `1 XR` inside the compound. **T107-clip-nonzero.pdf** (`b00f72307a64f8625edc6d95f9e386e9942fd495aba57a77d1190e539eeeafe0`) inherits `0 XR`. Both have two closed, unpainted mask contours. Illustrator’s public pages instead paint the resulting silhouette with `f`. Both use `20 20 120.001 80 re`. Only T106 adds `20 100 m` and the opposite-direction `60 80 40 -40.001 re`. PDFium at 72 dpi sampled white and #0077CC respectively at center, and #0077CC on the band in both. The 0.001 pt differences are in the public rectangles.

### Illustrator 31.0.1 on macOS

| Proof            | Original SHA-256                                                   | Preserving PDF 1.5 copy SHA-256                                    |
| ---------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| M179-rounded.pdf | `0659a1c641de8be26731e4615668a274e7042f24aca14d91dc077dea6d02cb6d` | `6fc9519f62d823d83e94908cf62431dc19d367ba994e23805817c6ae8e432b99` |
| M180-winding.pdf | `cede48ad42d0c2f7da2c65f8d7b6b587c39d77422447721b489f8076398ba26d` | `0ac254b3efcb3d8d957ef08ba3b6502bcbe69307c260088be07e4ec95b1349fa` |
| M181-rotated.pdf | `315a2d503354204c03275f9d6d6774e40899194f7f5da53d3c090604d080bc2a` | No save test                                                       |

- **M179** opened without warning with two independent rounded clip groups. The horizontal Band remained clipped when moved across the top edge. The mask selected separately with neither fill nor stroke. After undo and a preserving save, reopening kept the silhouette and separately selectable Band.
- **M180** opened without warning with centers hole / solid / hole. Each group contained a compound clipping path, Stripe and Panel. A preserving save reopened without warning with the appearance and three groups intact.
- **M181** showed the rounded rotated card, live “Sea glass” type and a separately movable embedded image inside the mask. The move was undone.

**Independent file checks.** Both preserving copies passed qpdf and Mondrian validation. Each had one native block with no explicit NumBlock. Comparing the Masks layer’s ordered move, line and cubic operands before and after save gave maximum absolute coordinate differences below 10⁻¹² pt (156 values for M179, 192 for M180). Both M179 masks retained four cubic corners. All three M180 native compounds retained both contours, even the solid center. Illustrator rewrote the public masks using nonzero clipping, omitting the redundant middle inner rectangle and reversing the hole rectangles. At 288 dpi, PDFium region classifications matched at every pixel of each pair (red below 120 for teal, otherwise green above 140 for ground, otherwise coral). Illustrator rounded RGB values, so this comparison checks silhouettes only.

**Script checks.** The original M179-rounded.jsx produced two separate rounded clipping groups, Vertical and Horizontal, each containing a clipping path, Band and Tile. The initial M180-winding.jsx stopped at line 91 with “The top item in the group must be a path item to create a mask” and left one unclipped panel and stripe. The revised exporter uses Illustrator’s Make Clipping Mask command for compounds. M182-compound.jsx (`a242f269eb9367fa3f4b24ee24b56601b0c50185c8b3b301ed7279f2ae812caf`) ran without error and produced three independent groups (Even odd, Nonzero, Reversed), each containing a compound clipping path, Stripe and Panel, with centers hole / solid / hole. The example generates M182 for the compound script. The simple-mask script now includes the revised compound helper, which the simple masks do not call. No script save/reopen was tested.

Other Illustrator versions, Windows, nested masks and multi-artboard mask placement lack desktop verification. Parsed input requires explicit contour closure and an end-path operator after clipping. Painting on that same path, text clipping modes and cross-layer artwork groups remain unsupported.

## Custom PostScript names in artwork

Run `node packages/mondrian/examples/illustrator-font-bindings.ts <directory>` after building, using an existing directory. M164 and M165 share one artwork description. Each requests DejaVuSans on a 34 pt point heading, the outer runs of an 18 pt mixed label and a reflowing 16 pt area paragraph. The middle word “and” uses Arial-BoldMT through the default mapping.

| Proof            | Public PDF substitutes      | SHA-256                                                            |
| ---------------- | --------------------------- | ------------------------------------------------------------------ |
| M164-courier.pdf | Courier, Helvetica-Bold     | `49a757112dafe49a579ca2311aaa0d74d5f685663769c46a5acf24fc78909924` |
| M165-times.pdf   | Times-Roman, Helvetica-Bold | `b86c19e77e06ce6051f2140e8c6dceacfa09cc59d562e35ada8f7f0ed4ccd58c` |

Automated checks compare the public font resources, reviewed PDFium renders, decoded native font names and character-run indices. The two decoded Illustrator streams are identical. The font files are external. These string bindings select WinAnsi substitutes without embedding fonts.

### Embedded public subsets

Run `node packages/mondrian/examples/illustrator-embedded-fonts.ts <directory>` after building. The tests use [Adobe Source Sans 3](https://github.com/adobe-fonts/source-sans) Regular TTF and Bold OTF (CFF1), distributed under the [SIL Open Font License](../tests/public/fixtures/source-sans/LICENSE.txt). `loadIllustratorFont` binds the public page to a licensed static face. This extension applies to artwork compilation. The existing-PDF bridge still rejects embedded custom fonts.

| Proof           | SHA-256                                                            |
| --------------- | ------------------------------------------------------------------ |
| M177-widths.pdf | `cfdde811add251f12925ebe9444aec434a7b3f3e3f16edcc69b15cd32005bf62` |
| M178-mixed.pdf  | `24babccbfe7495641921cd7cdf1bf22cc22cf9702b83efec47724a352c019361` |

**File and render checks.** Both built-package proofs passed qpdf checks. Poppler reported embedded, subsetted CID TrueType and CID Type 0C faces with Unicode maps, and extracted the supplied words including the literal hyphen. PDFium renders were visually reviewed. PDFium can normalize an end-of-line hyphen during extraction, so the test also checks the literal U+002D mapping. The native streams match those of exports with explicit substitutes.

For M177 at 12 pt, HarfBuzz advances from the original files sum to 58.212 pt Regular and 61.284 pt Bold. In the 60 and 63 pt frames starting at X 16 and 108 pt, PDFium reports the expected first origins at 16.894 and 108.858 pt and matches every shaped glyph origin within 0.001 pt. The Helvetica and Helvetica-Bold controls start at 14.662 and 105.828 pt, outside the same frames. These are advances and origins, not measurements of ink clipping.

**Illustrator 31.0.1 on macOS.** M177’s public preview showed two centered single lines. Before installation both native stories were highlighted pink and visibly substituted without a modal warning. Illustrator resolved the fonts dynamically after installation. Both lines remained centered, with Regular and Bold at 12 pt confirmed at the caret and no edit warning. M178 opened with both faces installed, without a warning or missing-font highlight. Widening the frame from about 44 to 80 pt joined black “well-” and teal bold “known” into one centered word without a visible gap. Narrowing restored the two lines. A separate preserving Acrobat 6 / PDF 1.5 save reopened without warning with two lines and repeated the joined line on widening. Post-reopen probes were discarded. These were visual checks, without a byte inspection of the resave or a measured comparison of Illustrator glyph positions. Other versions, Windows and other font families remain unverified.

## Live text inks

### Illustrator reference files

T90, T91 and T92 were independently inspected as preserved Illustrator 31.0.1 PDF 1.5 files. Each has one 240 × 120 pt CMYK artboard, one visible Type layer and one unthreaded point label, “Coast” in ArialMT Regular at 18 pt, with fill only, automatic leading, 100% scaling, zero tracking and no baseline shift. The text origin is **24 pt from the left, 59.87207 pt from the top**. The native point (8095.05957, 8190.87207), translation (−0.05957, 0) and ruler origin (8071, 8131) agree with the public PDF baseline at (24, 60.1279) measured from the lower left. The public ArtBox is [24, 54.2832, 71.0215, 75.5747]. Font resource indices, identifiers and other save metadata vary between files.

- **T90** inherits 100K and no fill overprint. **T92** adds `/59 true` and `/91 0` to its character run. The public graphics state sets both `op` and `OP` with mode 1. There is no painted stroke. These files do not isolate the meaning of `/91` or establish text stroke overprint.
- **T91** uses a `/CAITextPaint` character fill in field 53. Its UTF-16 name refers to a known style carrying the Sea Glass ink, full CMYK alternate (100, 0, 40, 0)% and paper fraction 0.6. The run also carries the tinted process fallback (40, 0, 16, 0)%. Illustrator reopened the file at **40% Sea Glass**.
- **T91’s public page differs from its editable artwork.** The Separation has a linear paper-to-full transform, and the page paints with `1 scn` (100%). Finder Quick Look looked more saturated than Illustrator. This observation is qualitative. Mondrian uses the requested 40% on both sides when authoring this example. Augmentation preserves the original public page and rejects existing Illustrator editing data.

### Independently generated proofs

Build the package, then run `node packages/mondrian/examples/illustrator-text-ink.ts output` with an existing output directory. No specimen is used at runtime. Point labels use the standard PDF Helvetica face mapped to ArialMT in Illustrator with explicit 21.6 pt leading. They match the specimen origin and size. The paragraph is a separate 185 × 65 pt reflowing frame with 18 pt type and 24 pt leading. The script now writes M161 for the paragraph. M114 below records the earlier export.

| Proof | Selected character results in Illustrator 31.0.1 on macOS                                                                                                                                          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M110  | 100K, Overprint Fill off                                                                                                                                                                           |
| M111  | Sea Glass 40%, off                                                                                                                                                                                 |
| M112  | 100K, on                                                                                                                                                                                           |
| M113  | Sea Glass 40%, on                                                                                                                                                                                  |
| M114  | One area frame. Both Glass runs at 40% and Deep at 80%. Only Over had Overprint Fill on. Black and Plain were 100K with it off. Widening reflowed the words and retained the checked ink settings. |

M110–M113 opened without observed warnings as live Arial Regular 18 pt text. The tester inserted a character in M110–M112. No missing ink or substitution was observed. M111 looked paler in the public preview than T91. Automated checks independently inspect the named style references, per-run settings and process fallback. Public plate renders measured peak Sea Glass coverage of 102/255 in M111 and M113 and 204/255 in M114.

**First-edit warning.** Entering M114 with the Type tool repeatedly prompted that the text was created in another version and editing might change layout. M117 (spot runs without overprint), M116 (process runs) and M115 (uniform black) gave the same warning. Continuing left “Black Glass Deep” and “Over Plain Glass” on their original two lines by eye in all four. These historical proofs warned even without mixed runs, spot colors or overprint. See the [single-field investigation and new package proofs](#fresh-area-text-and-the-first-edit-warning). The tester discarded edits. The M161 preserving resave is recorded separately below. These original checks do not establish plate output on press, color accuracy, other Illustrator versions or Windows.

## Live text strokes and spot alternates

### Illustrator-saved references

All nine supplied PDFs validated and rendered. Each is PDF 1.5 with Illustrator's preserve-editing flag set. T93–T100 share a 240 × 120 pt CMYK artboard, Type layer, one ArialMT 18 pt point story “Coast” and the T90 baseline. Each has three private compression blocks. Character fields 53 and 54 identify the fill and stroke. Fields 56 and 57 switch them on or off. Fields 59 and 60 independently control overprint. The specimens inherit a 1 pt stroke width from field 63. Even a spot **stroke** links to a named style defined with a **fill** paint command. The public pages can draw the same word twice, with a separate clipped stroke pass. Each native document still has one story.

| Reference | Character fill               | 1 pt character stroke        | Overprint |
| --------- | ---------------------------- | ---------------------------- | --------- |
| T93       | 100K                         | Process magenta              | Neither   |
| T94       | 100K                         | Sea Glass 40%                | Neither   |
| T95       | 100K                         | Process magenta              | Stroke    |
| T96       | 100K                         | Sea Glass 40%                | Stroke    |
| T97       | None                         | Sea Glass 40%                | Neither   |
| T98       | 100K                         | Sea Glass 40%                | Both      |
| T99       | Sea Glass 40%, RGB alternate | None                         | Neither   |
| T100      | 100K                         | Sea Glass 40%, RGB alternate | Neither   |

The public and native T94, T96–T100 records agree on the 40% tint. For T99 and T100 the public full RGB alternate is (0, 0.666641, 0.676666), and the native known style uses (0, 0.666641235351563, 0.676666259765625). The native tinted fallback is (0.6, 0.86667, 0.87059). The generated examples instead use the requested (0, 170, 173)/255 and interpolate from paper white, giving (0.6, 0.86667, 0.87137). The CMYK document model stays independent of the swatch model. Legacy CMYK preview operands for RGB spots are approximate. These checks establish neither colorimetric equivalence nor press behavior.

### Independent examples

Run `node packages/mondrian/examples/illustrator-text-strokes.ts output` after building, with an existing output directory. The example uses no Illustrator files. M118–M121 and M124–M130 use `withIllustratorEditing`. Automated tests compare the original page to augmented and rebuilt renders, decode the native story and inspect public paint independently. They cover live builders, parsed PDF input, Node and the browser encoder.

M118–M121 opened in Illustrator 31.0.1 on macOS without opening or first-edit warnings. Selecting characters confirmed Arial Regular 18 pt with 100K fill and 1 pt magenta stroke in M118. M119 removed the fill. M120 kept no fill and changed the stroke to 2 pt. In M121, “Sea Sun Sand” was one 32 pt point label with no fill and magenta strokes of 0.5, 2 and 1 pt respectively. Inserting x inside Sun inherited the heavier stroke and the neighboring words shifted with their styles intact. The edit was discarded.

M124–M130 correspond in order to T94–T100. On macOS Illustrator 31.0.1, all seven opened and allowed character selection without warnings. M124–M128 matched the respective fill, stroke, width and overprint settings in the table. M129 and M130 showed Sea Glass as a spot swatch in RGB mode, R0 G170 B173 in a CMYK document. M129 had 40% fill and no stroke. M130 had 100K fill and a 1 pt 40% stroke. An inserted X in M130 retained its visible outline and the caret indicated 40% Sea Glass at 1 pt. The tester discarded the edit. No M118–M130 save/reopen was tested.

The public Sea Glass plate measured 102/255 peak coverage wherever that ink was used. The Illustrator-saved inputs were inspected via their public streams, public renders and decoded native records. Mondrian’s optional-content selector could not isolate those external inputs for plate rendering.

### Stroked text transforms and caps

Run `node packages/mondrian/examples/illustrator-text-transforms.ts output` after building, with an existing output directory. These independent proofs use the optional Illustrator module. On Illustrator 31.0.1 for macOS all four opened and allowed Type selection without a warning. The tester reported no unexpected visual differences and closed without saving. A temporary replacement of the second M134 label was discarded.

| Proof | Desktop observations                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M134  | Both rotated Coast labels showed 24 pt type and a 1 pt stroke.                                                                                                            |
| M135  | Three labels showed 32 pt type. Stroke widths were 1, 1 and 2 pt. A 2× text matrix enlarged the 16 pt glyphs alone. A 2× graphics transform enlarged both glyphs and pen. |
| M136  | Horizontal character scales were 75%, 100% and 125%, all with 1 pt strokes.                                                                                               |
| M137  | The Stroke panel showed round, projecting square and butt caps on Sea, Sun and Sand respectively.                                                                         |

The bridge folds uniform scale into the type size and keeps rotation or reflection on the frame. The pen width comes from the graphics transform alone. Direct artwork with a stroked run must use a unit-length orthogonal frame transform. Use `size` for uniform glyph scaling and `horizontalScale` for horizontal scaling. The horizontal factor (percentage divided by 100) and stroke width must fit five decimal places. The native character cap uses field 61. The automated checks compare decoded records and public renders across live and parsed input, augmentation and reconstruction. Reflections, arbitrary angles, transformed area text, save/reopen, print appearance, Windows and other releases were not established by these four desktop checks.

### Nonlinear tint control

M122 and M123 are ordinary PDFs with no native Illustrator data. Their 749 bytes differ at exactly one byte, the exponent in the Separation's type 2 tint function. Both validated. At 72 dpi the Sea Glass plate measured 102, 204 and 255 out of 255 at the three patch centers in **both** files. The following composite samples are specific to the pinned PDFium renderer.

| Named ink | M122 linear RGB | M123 quadratic RGB |
| --------- | --------------- | ------------------ |
| 40%       | 148, 213, 216   | 211, 237, 238      |
| 80%       | 0, 182, 186     | 72, 194, 197       |
| 100%      | 0, 170, 173     | 0, 170, 173        |

In the Codex preview and macOS file chooser thumbnails, M123’s first two squares looked lighter. The last looked unchanged. Direct generic PDF import into Illustrator 31.0.1 on macOS opened both without warnings. Each retained the named Sea Glass spot at 40%, 80% and 100%, but the first two patches looked the same between the two imports. This was a visual comparison. Neither was saved. These are import diagnostics, separate from native editing tests.

A quadratic alternate uses 16% of the full process-color change at 40% named ink and 64% at 80%. Substituting those amounts as the Illustrator tint would change the plate. A single rescaled swatch also cannot satisfy both samples. See [PDF 1.7, §§7.10.3 and 8.6.6.4](https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/PDF32000_2008.pdf), the [Illustrator SDK custom color style](https://ai-sdk-2020.84.nz/html/struct_a_i_custom_color_style) and [VectorCraft’s paint writer](https://github.com/storytold/vectorcraft/blob/3c87c3f789284dc3651c52eb8b3dd02344dc7c86/crates/eps/src/ai_editing/writer.rs#L1856-L1889). We have no verified native curve encoding. Editable export rejects nonlinear alternates for both builder and parsed inputs. Ordinary PDF export keeps the curve.

### Area-text warning after saving

The tester acknowledged the M114 warning, left the text and artwork unchanged and saved a separate preserving PDF. Entering text after reopen prompted again. The tester canceled and reported the same two visible lines. The resave has one private block, one 185 × 65 pt area frame, an 18 pt first baseline, 18 pt Arial with 24 pt leading, six runs, two Sea Glass styles, overprint on Over and a saved layout cache. Its public page paints 40%, 80% and 40% tints at the expected words. This provides file-level evidence for the styles. No post-reopen typing or reflow was verified. A preserving resave and the presence of a layout cache were insufficient to clear the warning on this setup.

M131–M133 were specimen-assisted diagnostics based on M114. M131 added the resave’s composition record, M132 added the T93 font-version entry to that record, and M133 added a story reference. All three validated and matched M114’s public render at 144 dpi. On Illustrator 31.0.1 for macOS each opened without an opening warning, then showed the same different-version warning on first text entry. The tester canceled each prompt. The lines visibly ended in Deep and Glass both before and after cancellation. There were no edits or saves. None of these diagnostic records ships in the exporter.

### Fresh area text and the first-edit warning

T101 was authored from scratch in Illustrator 31.0.1 on macOS. Its PDF 1.5 data includes three private blocks and the preserve-editing flag set to 1. The tester reported no warning on reopen or first text entry. A temporary X in the first Glass left both lines ending in Deep and Glass. The edit was discarded. M115 is the earlier generated black control that warned on first entry.

| File                 | SHA-256                                                            |
| -------------------- | ------------------------------------------------------------------ |
| T101-area-native.pdf | `dfd8a572f4af0c2e35d23e34f224f43a459bd77e7c835976fa119db72bc435b7` |
| M115-black-frame.pdf | `a806aa3a69193b277b169014fc802f56347e97d3cdd4b5190ccd4cd5b52897c9` |

Both have a 340 × 120 pt CMYK board, a Type layer, a rectangular confining path from (24, 18) to (209, 83) in top-down artboard coordinates, and one native ArialMT paragraph “Black Glass Deep Over Plain Glass” followed by a return. Both have 18 pt type, explicit 24 pt leading, a fixed 18 pt first baseline, left alignment, 100K fill, no visible stroke and no active overprint. T101 inherits black from the character style, explicitly sets horizontal scale to 1 and uses a translated engine path. Its stored bounds are about 184.99854 × 64.99902 pt, with the top left at (8044.64893, 8149.29590) plus (0.35113, −0.29569) relative to the canvas origin (8021, 8131). That places the top left at (24.00006, 18.00021) on the board. M115 uses an exact 185 × 65 pt engine rectangle and an identity transform. The T101 cache places baselines at 18 and 42 pt in the frame, consistent with zero inset. M115 lets Illustrator compose the lines.

Both public pages start at PDF (24, 84). T101 uses a subset of ArialMT with an 18× text matrix and a rounded −1.333 line displacement (23.994 pt). M115 uses Helvetica at 18 pt and 24 pt leading. Neither identical font metrics nor pixel equality between the two source PDFs is assumed. Both native text documents report 7.11.0. T101 also carries additional font, style, composition and layout data.

The M138–M157 controls all validated and rendered identically to M115 in PDFium at 144 dpi. They change private data only. For each desktop check below on macOS Illustrator 31.0.1, the document opened normally. The tester canceled any first-entry warning and observed unchanged line endings before and after entry or cancellation. No control was edited or saved.

| Diagnostic       | Private change relative to M115                                      | First text entry   |
| ---------------- | -------------------------------------------------------------------- | ------------------ |
| M138             | T101 primary text document                                           | No warning         |
| M139             | M138 without the saved line and glyph layout                         | No warning         |
| M140             | M139 without the story’s composition reference                       | No warning         |
| M141             | Composition record, reference and paired font-version entries        | Warning            |
| M142             | T101 text document preferences and composition record                | Warning            |
| M143             | T101 text resources, retaining the M115 frame, story and preferences | No warning         |
| M144, M145       | Conditional frame and default-style controls                         | Skipped after M143 |
| M146             | Add only field 34 set to zero in the normal paragraph style          | Warning            |
| M147             | T101 normal paragraph style alone                                    | No warning         |
| M148, M149       | Conditional character-style and font controls                        | Skipped after M147 |
| M150             | Only the nested paragraph field `/32 << /38 0 >>`                    | Warning            |
| M151             | Paragraph fields 21 through 29                                       | No warning         |
| M152, M153       | Conditional spacing and trailing-field controls                      | Skipped after M151 |
| M154, M155, M156 | Only `/23 false`, `/24 0` or `/26 false` respectively                | Warning in each    |
| M157             | Only `/29 false` in the normal paragraph style                       | No warning         |

M147 isolated the normal paragraph style. The original M115 omits field 29 there, the warning-producing M114 resave contains `/29 true` and T101 contains `/29 false`. The M157 single-field result shows that explicitly writing false was sufficient in this control. Neither a saved line cache nor a composition link was necessary. The underlying meaning of this private field and the conditions for all Illustrator layout warnings remain unknown.

### Independent area-text retest

Run `node packages/mondrian/examples/illustrator-area-entry.ts output` with a fresh output directory after building. The exporter writes `/29 false` once in the named normal paragraph style when a document contains an area frame. It leaves the separate document defaults, per-story runs and point-only documents unchanged. The implementation uses no specimen data.

M160 matches M157’s decoded primary text data and surrounding native artwork. M161, M162 and M163 each differ by only that one field in decoded artwork compared with M114, M106 and the viewport-corrected fixed-text example respectively. All four PDFs validated. Each public page matched its preceding control pixel for pixel at 144 dpi in PDFium. This comparison does not measure Illustrator’s display or print output.

On Illustrator 31.0.1 for macOS all four package outputs opened and allowed first text entry without warnings. The tester discarded the following probes without saving.

| Proof               | Desktop observations                                                                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M160 black          | The lines ended in Deep and Glass. Inserting X preserved the line breaks.                                                                                                                                     |
| M161 mixed          | The same line endings survived an X insertion, which inherited Sea Glass 40%. Both Glass runs showed 40% and Deep 80%. Overprint Fill was on for Over and off for the first line, Plain and the second Glass. |
| M162 Coastal Garden | Narrowing the paragraph reflowed three lines to four.                                                                                                                                                         |
| M163 fixed          | Widening the frame kept “Salt and sun” and “Wind and rain” on separate lines.                                                                                                                                 |

In a separate run, the tester entered M161 without editing and saved a separate M161-Illustrator-resave.pdf with Acrobat 6 / PDF 1.5 and Preserve Illustrator Editing enabled. The copy reopened and allowed first Type entry without a warning. The lines still ended in Deep and Glass before and after entry. A temporary X in the first Glass inherited Sea Glass 40% and kept those endings. The tester discarded that edit and preserved the original. This is one reported desktop round trip on macOS Illustrator 31.0.1. The saved copy was not independently inspected. It does not establish the other runs’ settings after saving or behavior under other presets.

M162’s SHA-256 is `fb80a8bc2a72b5402bca168f352aa1f356b611298c155d403dc9427e706cc5e1`. The browser encoder reproduces this digest. Windows, other Illustrator versions, other fonts and arbitrary combinations remain unverified.

## Opening view and coordinates

Illustrator 31.0.1 on macOS showed two independent effects on the same 612 × 672 pt Coastal Garden page. Changing the private creator line corrected the Transform coordinates. Adding an explicit view centered the page. The public PDF creator stayed Mondrian throughout.

| Proof | Private creator                   | Saved view | Initial display                      | Sun center X, Y in pt |
| ----- | --------------------------------- | ---------- | ------------------------------------ | --------------------- |
| M89   | Mondrian                          | No         | Gray pasteboard at 66.67%            | −3424.5, −3612.5      |
| M95   | Illustrator compatibility control | No         | Whole page right of center at 66.67% | 447, 259              |
| M96   | Mondrian                          | Yes        | Centered at 123.33%                  | −3424.5, −3612.5      |
| M97   | Illustrator compatibility control | Yes        | Centered at 123.33%                  | 447, 259              |
| M98   | Mondrian 24.0                     | No         | Gray pasteboard at 66.67%            | −3424.5, −3612.5      |
| M99   | Mondrian with format label        | No         | Whole page right of center at 66.67% | 447, 259              |

All six opened without warnings. Sun remained 76 × 76 pt. The 3,871.5 pt shift on both axes matches half the difference between 16,383 and 8,640 pt canvases. The internal reason Illustrator selects a coordinate convention remains inferred. M100–M105 were conditional diagnostics and were not run.

The exporter writes `%%Creator: Mondrian (Adobe Illustrator(R) 24.0 compatible)` in both private headers. The version is a format marker. It does not establish compatibility with Illustrator 24. The saved view fits the combined bounds of all artboards in a reference window derived from Illustrator saves. Layer visibility and locking remain in the layer records. Augmentation leaves the source PDF’s own creator and public view settings alone.

### Built package retest

All four files opened without warnings, unexpected page clipping or apparent visual regressions on the same setup. The tester closed each without saving.

- **M106** opened centered at 123.33%. Sun measured 76 × 76 pt with center X 447 pt and Y 259 pt. The title was editable, paragraph replacement reflowed and Illustration toggled independently.
- **M107** showed both complete artboards together on open, with the red West and blue East marks.
- **M108** opened centered at 479.33% with the complete page, tiles and label visible, Paper locked and Extra hidden.
- **M109** opened centered with the complete page and both clipped stripe groups visible, including the rotated group.

To reproduce, build the package and run `node packages/mondrian/examples/illustrator-coverage.ts output` with a fresh output directory. M106–M109 were the M89, M90, M87 and M94 examples respectively at the viewport revision. The current M89 output includes the later M162 paragraph change. M106’s SHA-256 was `dc6cdf612a83c6fb23e8d7692172357726787faac22256eb5761598e0a8c8a16`.

Across the eight examples, all nine public pages matched their pre-change PDFium renders at 144 dpi. The decoded artwork matched after removing the creator and view changes. Automated checks also cover small artboards and boards wrapped across rows. The desktop tests did not cover those extremes, other window sizes, display scaling, platforms, versions or saving and reopening these four new exports. Exact zoom and framing may vary by workspace.

## Extension test cases

The following checks exercise the generated examples in Illustrator. Their original file numbers identify the designs. Regenerating them now includes the opening view described above.

- M87 uses nested groups, duplicate names, a locked Paper layer and a hidden Extra layer. Show Extra to reveal a third tile. Check the two individual tiles in the inner group and edit the caption.
- M88 combines bold and italic type in one title, two hard paragraphs in one frame, spaced text with a raised digit, an outlined label and a rotated label. Widen the frame and check the hard return remains.
- M89 regenerates Coastal Garden with the explicit baseline rule. Check paragraph placement and reflow. The previous M67 byte digest was `9d47e9401013cde40ccd5964536734705005f370b59cc7006e83b43cb0115197`. The M67 and M84 results below refer to the earlier exports. They do not establish desktop behavior for regenerated text records.
- M90 uses two top-aligned artboards with a shared Art layer. Check that the red rectangle and West label appear on Page 1, the blue rectangle and East label on Page 2. Each mark should move independently. This tests the shared page dictionary arrangement inferred from PDF-compatible AI files.
- M91 compares a CMYK fill, a 40% Sea Glass spot tint and 50% gray, each with a 2 pt overprinting black stroke. Check the document mode, swatch type, tint and Attributes panel. Color appearance and profile assignment require independent checks.
- M92 repeats one JPEG upright and turned 90° counterclockwise. Select each image and check the white squares at the bottom and right respectively. M93 uses two rows of color with opaque, half-transparent and clear columns. Hide Ground to inspect the image. These checks do not measure color or establish ICC profile assignment.
- M94 clips three oversize bands to a rectangle and a second rotated rectangle. Check the clipping groups and move a band inside a mask. The two placements should be independent.

The encoding references include [VectorCraft’s editing writer](https://github.com/storytold/vectorcraft/tree/3c87c3f789284dc3651c52eb8b3dd02344dc7c86/crates/eps/src/ai_editing) and [PROOF’s native record experiments](https://github.com/vurglepuddle/PROOF/blob/vector-workspace/doc/PROOF-ai-native-records.md). Neither project is a runtime dependency.

## Verify a Mondrian PDF in Illustrator

After building the package, run `node packages/mondrian/examples/illustrator-from-pdf.ts` from the repository root with an existing output directory as its argument. Open the two files below directly in Illustrator. The original M84 and M86 opened without warnings but initially showed the pasteboard. The tester used **Fit Artboard** to see the page. Those checks predate the opening view change.

### Parsed PDF with live text

`M84-augmented-garden.pdf` uses the original paragraph dimensions supplied through `areaText`. The source PDF retained layer names but lacked item names, so Illustrator showed generic Item names. At fit view the page and line endings visually matched the public preview.

The tester edited the title and paragraph, then dragged the right edge of the area frame inward. The paragraph reflowed from three lines to four in Arial Regular at 17 pt with 25 pt leading. The sun moved independently as a path. Hiding and restoring Illustration left Typography visible.

### Live builder with compound paths

`M86-compound-paint.pdf` contains two independently selectable compound paths. Each has two closed rectangular contours with the same winding direction, a teal fill and a dark 2 pt stroke. After Fit Artboard, both paths and their outlines were visible without any styling changes. The nonzero center was solid teal. The even-odd center showed the orange background. The tester selected and moved each compound path separately.

### Save and reopen

The tester saved separate copies of both examples with Custom, Acrobat 6 / PDF 1.5 and **Preserve Illustrator Editing Capabilities** enabled. Both reopened without warnings with their compositions and named layers intact.

- The garden retained the edited text and narrower paragraph. A further area-text insertion worked.
- The compound example retained the Labels and Shapes layers. Both compound paths remained independently selectable and movable.

The tester discarded the post-reopen edits. These are visual and interactive observations. The two saved copies were outside the independent file inspection below. Desktop testing of compound paths did not cover fill alone, stroke alone, open or mixed contours, other geometries, repeated saves or AI saves.

## Artwork-first desktop checks

These checks used the original M67. Running `node packages/mondrian/examples/coastal-garden.ts` with an existing output directory now generates the M162 revision of `Coastal Garden - Editable.pdf`. Check the Paper, Illustration and Typography layers, the point labels, the reflowing paragraph and the movable Sun path. Drag the frame edge to check reflow. Editing width in Transform can scale the type.

### Repeated saves

The tester started each format from a fresh M67, then used the reopened copy for each successive generation. Before each save, the tester edited the title and paragraph and moved Sun. All six saves reopened without warnings with the edits, named layers, live title, reflowing paragraph and selectable Sun intact.

| Format | Settings                                                                  | Generations |
| ------ | ------------------------------------------------------------------------- | ----------- |
| PDF    | Acrobat 6 / PDF 1.5, editing preserved                                    | 3           |
| AI     | Illustrator 2020 compatibility, PDF compatibility and compression enabled | 3           |

Illustrator 2020 was a save option. All files were opened in 31.0.1. A separate preserving High Quality Print PDF 1.4 save followed by another edit and Cmd-S retained both generations of edits and named layers through two reopens.

### PDF presets

Each run started from a fresh M67 with matching title and paragraph edits and a 6 pt move of Sun. All four preserving copies reopened without warning. After reopening each preserving copy, the tester edited the title, narrowed the frame to reflow the paragraph from three lines to four at 17 pt with 25 pt leading, moved Sun and toggled Illustration independently.

| Run | Starting preset     | PDF | Preserve | Public page paint | Illustrator result                            |
| --- | ------------------- | --- | -------- | ----------------- | --------------------------------------------- |
| P1  | Illustrator Default | 1.6 | On       | DeviceRGB         | Native checks passed                          |
| P2  | High Quality Print  | 1.4 | On       | DeviceRGB         | Native checks passed                          |
| P3  | Press Quality       | 1.4 | On       | DeviceCMYK        | Native checks passed                          |
| P4  | Smallest File Size  | 1.5 | Off      | ICC-based RGB     | Warning, one Layer 1, three independent lines |
| P5  | Smallest File Size  | 1.5 | On       | ICC-based RGB     | Native checks passed                          |

**Why preservation matters.** The two Smallest File Size copies had identical public drawing commands and identical PDFium pixels at 96 dpi. Only the preserving copy retained native artwork. With preservation off, extending the first line left the following lines unchanged. A separate preservation-off control gave the same result.

**Color.** Compared side by side in macOS Preview at the same apparent scale, Press Quality looked warmer and yellower than High Quality Print, with more muted greens and sun. Composition, text and positions visually matched. Separately, a 96 dpi PDFium comparison found a maximum difference of 8 levels per 8-bit RGB channel between those two files. The other three preset renders matched High Quality Print exactly. Neither observation establishes print color accuracy.

### Additional desktop coverage

- **Typography.** Checks covered multiple stories, colored text, accented characters, literal backslashes and fractional sizes. Widening a 135.75 pt frame to 208.6776 pt changed two lines to one. Narrowing the companion frame to about 135.86 pt restored two lines. Both retained 11.5 pt Arial Regular with 14.375 pt leading.
- **Larger artwork.** Tidal Atlas (M76) used seven layers, 178 items and 144 dense traces with 147,600 wave anchors. Individual paths, layer visibility and text remained editable after a preserving PDF 1.5 save. Narrowing a frame caused overset or clipping. Widening restored the ending. Sampled strokes looked continuous at 600% zoom.
- **Illustrator script.** Running `Coastal Garden.jsx` through File → Scripts → Other Script created an unsaved RGB document. Edits, named layers and live text survived a PDF-compatible AI save and reopen. The script and PDF examples use different default faces. With matched Arial settings, the paragraph had the same line endings at 17 pt with 25 pt leading.

## Automated checks

The suite compares original PDF objects and rendered pages, validates serialized files and inspects decoded Illustrator records. It checks that the live builder retains item names and explicit frame geometry and that ambiguous multiline input requires a frame or an explicit choice to use separate labels. The compound-path regression checks paint on every contour, including fill alone, stroke alone and combined paint on mixed open and closed contours.

The browser and Node encoders produced identical M86 files when both ran under Node. The artwork-first compound example produced the same decoded artwork and 144 dpi PDFium pixels as M86. Neither that separate export nor its JSX counterpart has a desktop result.

### Browser verification

A production Vite build in headless Chromium 156 on Linux produced byte-for-byte matches with Node for M67 (10,311 bytes) and M84 (9,914 bytes). The original parsed garden still serialized identically after export. The browser rejected multiline text without frame instructions before fetching the WebAssembly encoder. The first valid editable export loaded one additional JavaScript chunk. Concurrent and repeated exports matched.

The suite also decodes a multi-block browser export with Node and compares native data. Compressed bytes may vary with encoder versions. Other browsers and a separate Illustrator round trip starting from a browser download remain unverified.

### Independent file inspection

Mondrian parsed 11 Illustrator-saved PDFs and four PDF-compatible AI files from the artwork-first and script checks. PDFium rendered and extracted text from every page. The sample contained 14 Coastal Garden files and one Tidal Atlas file.

- All 13 preserving files contained ordered, decodable Zstandard blocks. Nine PDFs used `AIPDFPrivateData` and four AI files used `AIPrivateData`. Both preservation-off PDFs lacked native page data.
- All 73 decoded stories matched public text after whitespace normalization. The horizontal Sun centers agreed across both representations in all 13 preserving files.
- Only Illustrator Default and the four AI files exposed standard PDF optional content groups. The other preserving copies still had native Illustrator layers.
- Validation reported no errors. Six linearized PDFs each produced two `unreachable-object` warnings for the linearization dictionary and hint stream. The other nine files had no diagnostics.

File inspection covers selected records. It cannot establish interactive editing, pixel equality with Illustrator, exhaustive stroke fidelity or compatibility with arbitrary fonts, presets, versions or platforms. Windows remains unverified.
