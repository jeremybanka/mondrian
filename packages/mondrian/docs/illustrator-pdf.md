# Editable Illustrator PDF verification

`withIllustratorEditing(pdf)` adds native artwork to a supported builder or PDF document. It retains the source page content and resources, adds the Illustrator piece and updates the page modification date. The file is serialized anew. Automated tests compare the graph and rendered pixels, inspect the decoded native layer and story records, and verify rejection of unsupported input. In Illustrator 31.0.1 on macOS, M84 passed a preserving PDF round trip. M85 failed native compound-path paint. M86 is the pending retest.

For artwork-first input, `compileIllustratorPdfAsync` (browsers and Node.js) or `compileIllustratorPdf` (synchronous Node.js) generates a standard layered PDF page and a separate Illustrator document in the page’s `PieceInfo`. Both come from the same artwork. The package needs no Illustrator installation or specimen to generate them. A PDF viewer exercises the public page. Illustrator can instead open the private artwork and compose its text.

**The desktop evidence covers Illustrator 31.0.1 on macOS.** The tester opened the generated Coastal Garden PDF directly, edited it and saved separate PDF and AI copies. Both branches remained editable through three generations. An independent inspection of 15 Illustrator-saved files checked their public pages and private data. Only the desktop tests establish interactive behavior.

## Browser verification

A production Vite build in headless Chromium 156 on Linux generated Coastal Garden through `compileIllustratorPdfAsync`. The resulting 10,311-byte file matched the desktop-tested M67 PDF byte for byte (SHA-256 `9d47e9401013cde40ccd5964536734705005f370b59cc7006e83b43cb0115197`). Parsing and validation succeeded. Concurrent and repeated exports matched. The browser fetched one additional JavaScript chunk containing WebAssembly on the first valid editable export. The builder, parsed PDF bridge, standard PDF, JSX and a rejected invalid export ran before that fetch.

In the same browser environment, `withIllustratorEditing` rejected the parsed garden without a frame callback before the WASM fetch. With the original frame supplied, the 9,914-byte M84 file matched Node byte for byte (SHA-256 `cf884fcc9f1c571255e47db04ae3dae3b74b7e7e85d5c4799fb52e3d7583436c`). The source still serialized identically after export. Both M84 and a separate live-builder export parsed and validated successfully.

The browser encoder uses Zstandard level 3 with the same frame layout as the Node writer. The tests also decode a multi-block browser export using Node and compare its native data. Different encoder versions may produce different compressed bytes. These Chromium results establish byte equality for M67 and M84 only. The desktop reports below refer to the original files. Other browsers and a separate desktop round trip from the browser remain unverified.

## Reproduce the main check

1. From the repository root, create an empty directory and pass its path to `node packages/mondrian/examples/coastal-garden.ts`. Open `Coastal Garden - Editable.pdf` directly in Illustrator and use Fit Artboard.
2. Look for Paper, Illustration and Typography. Edit the point title and Café caption, insert a word into Planting advice and narrow the area frame by dragging its right edge. Changing width in Transform can scale the type. Select Sun as a path and move it. Toggle Illustration while leaving Typography visible.
3. Save a separate Adobe PDF with **Preserve Illustrator Editing Capabilities** enabled. Close it, inspect the public page in a PDF viewer and reopen the saved copy in Illustrator. Check the saved edits, then repeat the editing and visibility probes. Discard the probes.
4. For a separate AI test, start again from the original and save as Illustrator 2020-compatible AI with PDF compatibility and compression enabled. For the script workflow, run `Coastal Garden.jsx` through File → Scripts → Other Script.

## Desktop proofs

Proof numbers identify files in the verification campaign. Each result covers the reported operations only. The tester discarded exploratory edits unless a save is described below.

| Proof            | What the tester observed                                                                                                                                                                                                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M03–M05 and M12  | Individually movable anchors retained their paint. M05 showed both rows of fill-only, stroke-only and combined paths with 2 pt strokes where present. M12 restored placement on artboard A.                                                                                                                                  |
| M31 and M33      | Named layers, editable sun, separately movable stroked trunk and curved stem. The 508 × 248 pt illustration fit its artboard.                                                                                                                                                                                                |
| M40–M43 and M48  | Independently generated area stories opened as live text. M43, from the package, reflowed at 12 pt Arial Regular with 16 pt leading. Inserted words stayed green in M48.                                                                                                                                                     |
| M49 and M55      | Five separate area frames. The first title frame crossed the subtitle. The 58.14 pt frame in M55 retained the complete title and a visible gap.                                                                                                                                                                              |
| M56, M57 and M67 | M56 accepted a point edit at 12 pt with 14.4 pt leading. All four labels, including the accented caption, and the paragraph were editable in M57. M67 reproduced its decoded artwork from the package. Typography listed Planting advice, Caption, Subtitle, Title and Series. M67 itself was then edited in the save tests. |
| M68–M70          | The green 17.25 pt label read `Café (west) \ 02` with one backslash. Widening M68 crossed the sun. M69 and M70 cleared the sun, but the selected frames crossed the canopy.                                                                                                                                                  |
| M71 and M72      | After shortening the canopy, both frames and glyphs visibly cleared the tree and sun. Widening from 135.75 to 208.6776 pt gave one line. Narrowing the other copy to about 135.86 pt restored two. Both retained 11.5 pt Arial Regular with 14.375 pt leading.                                                               |
| M73 and M74      | The one-block control and two-block package PDF had identical decoded artwork. Both allowed selection of Tide 12, independent Tides visibility and live paragraph edits. The tester nudged Tide 12 in M74.                                                                                                                   |
| M76              | Tidal Atlas opened without warning. The tester selected Swell 1, Channel 24 and Shore 48 individually, nudged Shore 48, toggled Channel, edited Heading and Shore note and selected all three note frames. Narrowing caused overset or clipping. Widening restored the ending.                                               |

M76 has seven layers, 178 items and 144 dense traces with 147,600 wave anchors. At 600% the sampled strokes looked smooth and continuous, with no obvious missing, clipped or broken strokes. This was a visual spot check. The approximate half-second open time was an informal observation.

## Saves and reopens

All 11 planned rows had desktop results. The ten runs targeting native behavior passed their reported checks. P4 was a deliberate preservation-off control. Later probes were discarded, leaving the saved edits intact.

### Coastal Garden generations

The tester started each branch from a fresh M67, added `!` to the title and moved Sun three right-arrow steps. D1 added “native” before “plants” and used Acrobat 6 / PDF 1.5 with editing preserved. A1 appended “ More.” and used the AI options above. In both branches the tester appended `2`, then `3`, to the title and added the matching generation markers to the paragraph. Each second and third generation started from its reopened parent and moved Sun another 6 pt right.

| Branch                                       | First save          | Second save    | Third save        |
| -------------------------------------------- | ------------------- | -------------- | ----------------- |
| Preserving PDF                               | D1, “native plants” | D2, “D2”       | D3, “D2 D3”       |
| Direct AI                                    | A1, “More.”         | A2, “More. A2” | A3, “More. A2 A3” |
| Sun center X in both files, page coordinates | 450 pt              | 456 pt         | 462 pt            |

All six reopened without warning with named layers and live titles. Narrowing the paragraph produced four lines. Sun remained selectable. Independent Illustration visibility was reported for the PDF branch and A2/A3. Preview showed the page and markers for both second and third generations. The original page center X was 447 pt. The saved public paths and native paths agree on the three increments. Illustrator’s Transform panel used a different origin, reporting −3415.5 and −3409.5 pt for the last two generations in both branches.

### Five fresh preset saves

Each run appended “ PX” to Title and Planting advice and moved Sun +6 pt. Preview showed the whole page and both markers without visible clipping. All four preserving copies reopened without warning. The tester verified title insertion, three-to-four-line reflow at 17 pt with 25 pt leading, a nudgeable Sun and independent Illustration visibility. The reopened Transform X was −3418.5 pt in those four runs. All five public pages place the center at 453 pt.

| Run | Starting preset     | PDF | Preserve | Public page paint | Illustrator result                            |
| --- | ------------------- | --- | -------- | ----------------- | --------------------------------------------- |
| P1  | Illustrator Default | 1.6 | On       | DeviceRGB         | Native checks passed                          |
| P2  | High Quality Print  | 1.4 | On       | DeviceRGB         | Native checks passed                          |
| P3  | Press Quality       | 1.4 | On       | DeviceCMYK        | Native checks passed                          |
| P4  | Smallest File Size  | 1.5 | Off      | ICC-based RGB     | Warning, one Layer 1, three independent lines |
| P5  | Smallest File Size  | 1.5 | On       | ICC-based RGB     | Native checks passed                          |

P4 and P5 had identical decoded public page commands and identical rendered pixels at 96 dpi. Only P5 carried Illustrator artwork. In P4, extending the first line left the following lines unchanged. The earlier, separate preservation-off control (SM0) behaved the same way. Neither earns a native pass.

**Side-by-side Preview check.** The tester compared P2 (High Quality Print) and P3 (Press Quality) side by side in macOS Preview on the same display at the same apparent scale. Composition, text, PX markers and positions appeared to match. P3 looked warmer and yellower than P2, with more muted greens and a more muted sun. The earlier P3 check confirmed that colors were present and no clipping was visible. It did not compare colors across files.

**File and render checks.** P2 uses DeviceRGB paint operators and P3 uses DeviceCMYK. In a separate 96 dpi PDFium comparison, P1, P2, P4 and P5 rendered identically. The largest absolute difference between P2 and P3 was 8 levels on an 8-bit RGB channel. The Preview observation was qualitative. Neither check establishes print color accuracy.

P5’s private settings say Custom based on Smallest File Size. D2 and D3 retain an Illustrator Default collection label despite the reported Custom setting. The file headers confirm PDF 1.5 for D2, D3 and P5. A stored label alone cannot reconstruct the dialog or every effective option. The tester restored the observed General settings to Custom / Acrobat 6 / PDF 1.5 with preservation on in a separate, unscored save outside the supplied files. Hidden options were not compared.

### Additional workflows

- **High Quality Print repeat save.** A separate preserving PDF 1.4 save and subsequent Cmd-S retained edits and named layers through two reopens. The title stayed live and Sun was nudgeable. Only the final file was supplied. Its body ends in “More. Again.” This is separate from P2.
- **Script and AI.** The package JSX created an unsaved RGB document with three named layers, editable title and area paragraph, and a movable Sun. A separate JSX run saved to AI retained edits, layers and further editing on reopen. Its saved DejaVu Sans paragraph ends in “spread More..” in both representations. The original script uses different font and baseline settings from M67. With matched input, M75 JSX and M67 both showed Arial Regular 17 pt with 25 pt leading and lines ending “Group them”, “then leave” and “spread.” Placement agreed visually at Fit Artboard.
- **Tidal Atlas L1.** The tester added “ L1” to Heading, changed “beach” to “coast” in Shore note and nudged Sun six steps. A preserving PDF 1.5 copy reopened without warning with the edits and named layers. Channel visibility, Shore 48 manipulation and live text still worked. Inspection confirmed the two text changes, Sun X moving from 864 to 870 pt and 144 records of 1,025 anchors. The original used 25 private blocks and the saved copy used 26.

## Independent file inspection

The sample comprised 11 PDFs and four PDF-compatible AI files. Mondrian parsed every file and PDFium rendered and extracted text from one unrotated page per file. The 14 Coastal Garden pages measured 612 × 672 pt and L1 measured 1188 × 840 pt. PDF Info and XMP identify Adobe Illustrator 31.0 (Macintosh) and Adobe PDF library 18.00. The preserved native streams identify 31.0.1.

- All 13 preserving files had ordered, Zstandard-compressed Illustrator data that decoded through the native end marker. The nine preserving PDFs used `AIPDFPrivateData` blocks with round-trip version 31. The four PDF 1.6-compatible AI files used `AIPrivateData` blocks with round-trip version 24. The two preservation-off PDFs lacked Illustrator page data.
- The 12 preserving Coastal Garden copies each had three named layers, five stories and one area path. L1 had seven named layers, 13 stories and three area paths. All 73 decoded stories agreed with public extracted text after whitespace normalization. Body style records were 17/25 pt for Coastal Garden and 15/21 pt for Shore note. All 13 horizontal Sun centers agreed across representations. The comparison used the primary text document and selected path records. It did not reconstruct undo history or every private resource.
- Only P1 and the four AI copies exposed standard PDF optional content groups. The other preserving files still had native layers. Public layer controls and Illustrator editing data are independent.
- Validation reported no errors. Nine files had no diagnostics. Each of six linearized PDFs (P2–P5, the repeat High Quality Print file and SM0) produced two `unreachable-object` warnings. The objects were the linearization dictionary and the hint stream addressed by its byte offsets. These warnings remain recorded. They did not coincide with loss of native data in the preserving files.

## Historical diagnostics

All 81 numbered PDFs through M81 had desktop reports. M75 was a script. Of M00–M74, 39 passed the specified checks, six had limited observations, eight had partial results or layout caveats, 15 triggered recovery and seven opened blank. The separate 24-file historical kit is included in those totals (11 passes, six limited, four recovery warnings and three blank documents). M76 and the five corrected controls M77–M81 are additional files.

- **Recovery warnings** affected M08–M10, M13–M17, M19–M24 and M29. Where recovery was accepted, the artwork appeared as a linked file. Other attempts were canceled. These 15 files had spaces in private XML identifiers. The writer encodes spaces there and keeps the visible names readable.
- **Blank documents** included M44–M46, M52–M54 and M60. These opened with an empty Layer 1 and no warning. Explicit leading included `14.399999999999999`. Changing it to `14.4` restored M56. The writer rounds text engine values to five decimal places.
- **Limited checks** on M58, M59 and M61–M64 showed live editing without complete style or resource checks. M02 lacked visible paint. M07 opened with displaced artwork. M32, M34, M49 and M68–M70 had layout caveats. Later controls addressed the observed issues.
- **Specimen-assisted diagnostics** included M37 and M39, which reflowed without cached lines. M50 and M51 opened with and without a saved line cache. M52 showed that a borrowed cache alone was insufficient.
- **Separate controls** M77 and M78 isolated identifier changes in M17 and M21. M79–M81 isolated leading precision in M53, M54 and M60. All five corrected files passed their reported checks. Some initially showed gray pasteboard until Fit Artboard. The original failures still count. M65 and M66 also opened off-board and showed live 12 pt text after Fit Artboard. The tester did not measure placement to the pixel.

The historical failures also passed automated PDF rendering and native decompression. The controlled changes support the diagnoses for this sample. They do not establish a general Illustrator parser specification.

## PDF-to-artwork bridge checks

Direct conversion of a live builder retains object names, nested groups and supplied frames. The installed-package test checks a named single-line area frame and its conversion to a point label after ordinary PDF serialization and parsing. The declarative garden regression compares the grouped, rotated drawing and its flattened PDF proof at 96 dpi. These are automated checks.

After building, run `node packages/mondrian/examples/illustrator-from-pdf.ts` with a fresh output directory. The script produces M82, M84, M86 and the current artwork-first compound example as `compound-artwork.pdf` and `compound-artwork.jsx`. M83 and M85 identify the original files only. They were produced by commit `9d970f3`. The tests compare public pages with PDFium at 96 dpi, inspect native records and exercise the script against a simulated Illustrator document.

### Original paired proofs

- **M82-bridged-garden and M83-compound** have no desktop result. M82 uses the parsed public Helvetica proof and supplied paragraph dimensions. M83 converts the builder’s two same-winding compound shapes to artwork. Their regenerated PDF 1.5 pages matched the 120 dpi PDFium renders of M84 and M85 respectively. Decoded native artwork also matched within each pair. M83 therefore shares the suspect paint commands with M85.
- **M84-augmented-garden passed the reported desktop checks.** This PDF 1.7 proof uses `withIllustratorEditing` on M82’s parsed source with known paragraph geometry. It opened without warning, initially off the artboard. After Fit Artboard the page and paragraph endings visually matched the preview. Typography and Illustration were present with generic Item names. The title and area paragraph accepted edits. Narrowing the frame reflowed three lines to four in Arial Regular at 17 pt with 25 pt leading. The sun selected as a path and moved three right-arrow steps. Hiding and restoring Illustration toggled the artwork independently of text. Placement was not measured to the pixel.
- **M84 preserving PDF round trip.** The tester saved `M84-roundtrip-test.pdf` separately with Custom, Acrobat 6 / PDF 1.5 and Preserve Illustrator Editing enabled. The open-dialog preview showed the edits. The copy reopened without warning with the edit markers, narrower paragraph, composition and named layers intact. A further area-text insertion worked and was discarded. The original M84 was unchanged. This is one reported desktop round trip. The saved copy was not independently inspected.
- **M85-augmented-compound failed native paint.** This PDF 1.7 proof used the live builder. It opened without warning, initially off the artboard. Fit Artboard showed the orange background and both labels. Both teal shapes and their outlines were absent despite a correct PDF preview. Shapes items 1.2 and 1.3 selected separately as Compound Paths with both rectangular contours and anchors, but each had no fill and no stroke. Only after manual diagnostic fills did Nonzero show a solid center and Even-odd a hole. Geometry and winding were spot-checked. The Nonzero label accepted a live X. All probes were discarded without saving.

### Compound paint retest

M85 ended each outer contour with `n` (no paint) and its inner contour with `b` (fill and stroke). The old automated test explicitly expected this sequence. In the local `create-design` samples `equip.ai` and `lasertag.ai`, 33 multi-contour groups in the artwork used a fill operator on every contour. Those examples support testing per-contour paint. They do not establish how Illustrator handles combined paint.

**M86-compound-paint awaits desktop retest.** Each contour now carries the requested paint, retaining the open or closed form of the operator. The two paths stay separate, each with two contours and one shared winding rule. The decoded artwork differs from M85 only at zero-based byte offsets 5653 and 5988, both `n` to `b`. All PDF objects outside the private data stream matched, as did every public pixel at 144 dpi. The built Node and WASM encoders produced identical files. The latter ran under Node. The tests cover fill, stroke and combined paint with mixed open and closed contours. M84 was regenerated byte for byte.

| Proof                | SHA-256                                                            |
| -------------------- | ------------------------------------------------------------------ |
| M85 original failure | `546fc2c42f0688ade9d6912d70c135a00587a8f83c2db08c7bbf887ebdc79426` |
| M86 retest           | `816a84ef684c9b4fddef861c58fb31531a29bb1f359c35863256506217bdd1a0` |

Open M86 and use Fit Artboard. Before changing any style, look for two teal shapes with dark outer and inner outlines, a solid teal left center and orange showing through the right center. Select each independently as a Compound Path and check its fill and 2 pt stroke. A matching public preview alone cannot establish native paint.

### Peer importer comparison

The local `create-design` comparison exercised its PDF projection with an offset artboard, multiple streams, a page clip, a reflected transform and even-odd paint. Both the direct graph and the reparsed bytes produced the same triangle. In the reverse direction its file importer looked for `AIPrivateData` and did not recognize the editable PDF’s `AIPDFPrivateData` container. Given the decompressed native source directly, its parser and lowering code recovered M82’s 19 vector objects and M83’s two compound shapes with both fill rules, plus the background. It warned about unsupported text frames. This comparison establishes vector agreement only. The peer’s PDF projection outlines text, so a bridge reading those paths cannot recover its original text.

## Limits

The experimental native writer targets one artboard, visible unlocked flat RGB layers, individual paths and rectangles, and ArialMT point and reflowing area text within WinAnsi. The public page uses supplied lines in Helvetica. Illustrator recomposes with installed Arial. Check frame size, overflow and clearance in Illustrator. The script exporter has separate capabilities.

Only selected proofs underwent save and reopen testing. Other Illustrator versions, Windows, other presets and formats, arbitrary documents and fonts, exhaustive stroke fidelity, color-managed print output and pixel equality with Illustrator remain unverified. Illustrator 2020 was a save compatibility option. The file inspection checks stored evidence and cannot demonstrate GUI selection, editing, visibility or reflow by itself.
