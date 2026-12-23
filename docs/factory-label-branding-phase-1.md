# Factory label branding — Phase 1

The owner-provided LUX label reference is the visual target. Branding is a
presentation concern, not a change to bale identifiers or Priority Scan.

## Phase 1 source changes

- Shared branded label HTML: edge-to-edge 25.6% color panel on the left, uploaded
  logo (including its brand name) and editable category caption, white article
  area on the right, prominent item name, article and weight row, reference
  barcode and unchanged reference text. Piece count is retained.
- Settings: use existing company-scoped label banner artwork and color slot
  settings (upload, rename, recolor, add/remove); preview the new label using
  unsaved color/name edits before saving. Upload portrait/square logo art
  containing the brand name; no LUX, HMD or H&M artwork is bundled or synthesized.
- The relabeling screen previews the new candidate using the selected design and
  actual bale data. Existing print orchestration remains unchanged.
- Removed the forced H&M wordmark in current browser A4/A5/sticker markup and the
  unused legacy HMD logo fallback. German Goods article-to-color mapping and
  customer logo precedence are retained. Existing stored article and bale codes
  are not rewritten.
- Priority information is deliberately separate from brand color: canonical
  approved colors get their existing fixed letter; paper uses the saved swatch
  with contrast ink, and thermal stickers use the existing black letter on white.
  Historical colors are not remapped. No change to allocations, scans, barcode
  endpoint, inventory, accounting, permissions, or API shape.

## Subsequent implementation and release verification

Phase 2 integrated the shared label template into the actual print orchestration across stock entry, reprint, history, relabeling and other print paths. See [the implementation and release verification record](modules/factory-branded-bale-labels-phase-2.md). Keep A4/A5 paper placement
and duplicated/name-only sections aligned with existing physical stock. Confirm
Zebra mode separately (monochrome cannot reproduce a color panel). Verify actual
dimensions, font fitting, barcode quiet zones/scannability, image availability,
all priority letters and historical colors, mixed batches and reprints on real
printers. Only switch the default output once verified and approved.

The settings preview is illustrative (sample reference) and is not a production
print action. The relabeling preview is labeled as a candidate until print
integration. Existing company-scoped art storage and permissions are reused; no
connector-visible business operation or authorization contract is added/changed.

No CI requested for Phase 1. Full release checks, and physical printing tests,
remain required before merging/deploying the complete feature.
