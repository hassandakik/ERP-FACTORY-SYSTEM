# QZ print optimization — native sticker / hybrid A4

Phases 5–6 are opt-in workstation formats. The existing signed QZ Tray PDF
path is the default, including A5, and the prior manual browser fallback
remains unchanged. No HMD Print Agent dependency or server configuration
changes are required.

## Qualification

1. Open the existing authorized Print Settings panel on each PC and select
   two different printers with working, trusted QZ signing credentials.
2. Native sticker: confirm the printer supports ZPL graphic printing at
   12 dots/mm (300-DPI class) with 3 × 1.97 inch media. Do not use this
   option for a 203-DPI or unknown/non-ZPL printer. Print the native test.
3. Accelerated A4: print the accelerated A4 test on the selected paper printer.
4. Check physical dimensions, artwork, text, priority letter/color, barcode
   quiet zones and scan of the test reference. Compare with standard PDF,
   including timing between clicking Print and the physical output.
5. Only after verifying each test click its "Test printed correctly — enable"
   button. Each qualification is local to the browser and printer assignment.
   Changing assignments resets qualification; changing driver/media with the
   same printer name requires manually disabling and retesting.
6. "Use standard PDF" immediately restores the proven format. If the direct
   request has been sent and acceptance is uncertain, inspect the printer
   queue before manually reprinting only the pending label(s).

## Formats and safety

- Native sticker: draw existing sticker layout at 914 × 600 physical dots,
  preserve the original barcode raster and grayscale artwork, threshold to
  the thermal device's 1-bit bitmap, and compress the graphic using bounded
  ZPL ASCII row repetition. The signed QZ exception admits only this strict
  graphic grammar and the assigned sticker printer (not the paper printer).
  No printer configuration, downloads, files, or arbitrary commands. Up to
  16 labels per raw batch; unsupported/oversized inputs revert to PDF before
  any raw job is submitted. A raw failure is never silently retried.
- A4 hybrid PDF: exact 210 × 297 mm, using the current 300-DPI browser page
  raster and its measured barcode bounds. The original barcode pixels
  (including grayscale edge coverage) are represented as vector rectangles.
  Other artwork and text remain lossless native-resolution image tiles;
  no font substitution or JPEG compression. Unsupported pages use standard
  raster PDFs. The 300-DPI source pixel grid is preserved, though vector and
  tiled rendering may differ slightly at edges in actual PDF rasterizers.
- Queued jobs retain their exact company, printer mappings, and qualifications
  and will not send if those change. Signed paper/sticker submissions remain
  independent and parallel. Manual fallback is offered for pending labels,
  never for confirmed ones.

## Development verification

Local Chrome fixture: actual label HTML, versioned logo, barcode SVG, fixed
sizes, successful 300-DPI raster and hybrid PDFs, verified vector barcode,
decoded native graphic compared dot-for-dot with source threshold bitmap,
two-label native batch and no leaked iframe. Sample A4 file: 486,540 bytes
standard vs 394,371 bytes hybrid (~19% smaller); local render preparation
320 ms vs 346 ms. This is a sample, not a physical printer throughput claim.
Poppler 300-DPI rasterization: both PDFs produced 2481 × 3508 output pixels;
mean absolute channel difference 0.57/255. Signed mock QZ integration:
six verified RSA signatures, exact raw format, wrong-printer and arbitrary
command rejection, partial-failure handling without automatic retry, and
assignment invalidation. Unit regression coverage added for grammar, hybrid
geometry, mixed printing and the routing/queue behavior.

Full repository CI and real Windows printer/driver and scanned barcode
qualification are not included in this local development verification.
Phase 7 is physical workstation timing and print-quality/scan qualification.
Only enable a candidate if it works correctly and is faster on that PC.
