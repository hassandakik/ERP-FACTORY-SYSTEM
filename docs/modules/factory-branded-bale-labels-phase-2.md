# Factory branded bale labels — Phase 2

## Implemented
- One shared responsive label template for browser stickers (3 × 1.97 inches), A4 portrait (one sheet per bale; detail at top and name-only at bottom), A5 portrait (two sheets per bale; preserve preprinted first-page space and second-page top margin).
- Full-height left panel uses the selected company-specific color slot and uploaded artwork; artwork is contained rather than cropped. The right side uses the actual bale name, actual article code, weight, pieces, reference barcode and reference text. No synthesized HMD/H&M mark.
- Priority Scan preflight, saved assignment snapshots, and reprint audits are unchanged. Paper keeps the exact recorded priority color and letter (legacy nonpalette colors retain their plain swatch); the thermal sticker keeps the black letter. The grade/branding color is not the priority color.
- Applied to stock entry, Reprint Labels, Bales History/repacking, location inventory, relabeling and wipers re-entry. Preview and actual printing share the renderer. Print windows refresh company-scoped design colors and wait for artwork, barcode and fonts. Text fitting avoids silent truncation; image load or fit errors cancel that print.
- Existing monochrome Zebra RAW remains available for unbranded/nonpriority labels. Branded or priority labels are routed through browser printing; use a color-capable printer for the colored brand and paper priority box.
- Existing article codes and barcode identity remain unchanged. No accounting, inventory, database schema or priority allocation changes.

## Phase 3 release verification
Software verification: the local Chromium HTML rendering measured the sticker at 288 × 189 CSS pixels (3 × 1.97 in), A4 content at 756 × 523 CSS pixels within each half, and A5 content at 522 × 465 CSS pixels on the first sheet. Full-height brand panels and nonzero barcode areas were observed in all three formats; the local Node smoke verified all eleven saved priority colors/letters, branding scope, explicit blank branding, and invalid priority-color rejection. These use sample art and bar patterns, not physical print scans.

Physical acceptance remains separate: confirm the new design on each physical printer and actual paper stock at 100%/actual size with headers/footers disabled and appropriate color settings. Scan the reference on the printed sticker and paper for each format, confirm existing priority color/letter behavior with real saved assignments, and validate long names, logos, mixed-brand batches and company isolation. Compare real print output against the approved design before merging into main.

## A4/sticker correction (3.40.1)
A4 uses two large centered logo areas, one 76.2 × approximately 50 mm detail at the right of the upper half, and a name-only bottom section. The standalone 3 × 1.97 inch sticker retains its colored logo panel. Existing `REF` prefixes are not repeated; reference data and priority colors/letters are untouched. Exterior white or transparent banner padding is trimmed locally at print time; original company artwork is unchanged. Paper and sticker are distinct print jobs. If a second popup is blocked, the paper preview offers a screen-only Print separate sticker button that opens the sticker-sized document in that same tab. Desktop separate tabs still work and the sticker dialog is requested after the paper dialog closes. Mobile printer/handheld barcode acceptance remains a physical test.

## A4 print finishing (3.40.2)
Color captions and pieces text are no longer printed by the shared label renderer; stored values, artwork, scan data and priority assignments remain unchanged. The A4 detail remains 76.2 × 50 mm, with a 3 mm clear margin before the exact 148.5 mm midpoint; names sit slightly lower in both halves. All outside margins remain 5 mm. Confirm printer output at actual size before cutting.
