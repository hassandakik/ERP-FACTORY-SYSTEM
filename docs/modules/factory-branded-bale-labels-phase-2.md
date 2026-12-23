# Factory branded bale labels — Phase 2

## Implemented
- One shared responsive label template for browser stickers (3 × 1.97 inches), A4 portrait (one sheet per bale; detail at top and name-only at bottom), A5 portrait (two sheets per bale; preserve preprinted first-page space and second-page top margin).
- Full-height left panel uses the selected company-specific color slot and uploaded artwork; artwork is contained rather than cropped. The right side uses the actual bale name, actual article code, weight, pieces, reference barcode and reference text. No synthesized HMD/H&M mark.
- Priority Scan preflight, saved assignment snapshots, and reprint audits are unchanged. Paper keeps the exact recorded priority color and letter (legacy nonpalette colors retain their plain swatch); the thermal sticker keeps the black letter. The grade/branding color is not the priority color.
- Applied to stock entry, Reprint Labels, Bales History/repacking, location inventory, relabeling and wipers re-entry. Preview and actual printing share the renderer. Print windows refresh company-scoped design colors and wait for artwork, barcode and fonts. Text fitting avoids silent truncation; image load or fit errors cancel that print.
- Existing monochrome Zebra RAW remains available for unbranded/nonpriority labels. Branded or priority labels are routed through browser printing; use a color-capable printer for the colored brand and paper priority box.
- Existing article codes and barcode identity remain unchanged. No accounting, inventory, database schema or priority allocation changes.

## Phase 3 release gates
Run full regression/CI only when authorized. Confirm the new design on each physical printer and actual paper stock at 100%/actual size with headers/footers disabled and appropriate color settings. Scan the reference on the printed sticker and paper for each format, confirm existing priority color/letter behavior with real saved assignments, and validate long names, logos, mixed-brand batches and company isolation. Compare real print output against the approved design before merging into main. 
