# QZ print optimization — native sticker / hybrid A4

Phases 5–7 add opt-in workstation formats and physical qualification. The existing signed QZ Tray PDF
path is the default, including A5, and the prior manual browser fallback
remains unchanged. No HMD Print Agent dependency or server configuration
changes are required.

## Physical workstation qualification (Phase 7)

1. On the actual PC, open authorized Print Settings and select two different
   printers with trusted QZ signing credentials. Keep both printers idle
   during the comparison and warm the target using its standard test button.
2. Native sticker: explicitly confirm the printer supports ZPL graphics at
   12 dots/mm (300-DPI class) and 3 × 1.97 inch media. Do not use raw ZPL on a
   203-DPI, unknown or non-ZPL printer. A4 requires no raw printer language.
3. Open **Compare print speed and quality** on the appropriate printer.
   It compares four one-label tests in standard, accelerated, accelerated,
   standard order, using the same current company artwork and priority S.
   A fresh test reference is used each time; no production record is created.
4. Press **Label finished printing** immediately after the physical label
   exits the printer, not merely when QZ acknowledges a job. Then scan the
   reference and check dimensions, orientation, artwork, text, priority
   letter/color (monochrome on sticker), and barcode. Each trial must be
   acknowledged by QZ, physically timed, scanned and quality-confirmed.
5. Enable faster printing only if both accelerated trials are faster and
   the average physical-time gain is at least 200 ms and 5%. These are
   operator-measured timings, not a printer sensor or QZ completion status.
   A failed, unsupported, mis-scanned, unqualified or slower comparison
   leaves standard PDF active. Never blindly resend an uncertain test;
   inspect the spooler/output first.
6. Results are stored only in this browser for the exact selected printer
   and format. Assignment changes invalidate the corresponding evidence;
   replacement media/driver/printer with the same name requires retesting.
   Use **Use standard PDF** to disable acceleration immediately. Existing
   production manual fallback still opens only pending label previews,
   requiring explicit print if acceptance was uncertain.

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
Phase 7 implements the operator-assisted physical qualification above. It
cannot certify an actual device without those measured/scanned trials on the
workstation. No printer is automatically marked qualified by simulated tests.
