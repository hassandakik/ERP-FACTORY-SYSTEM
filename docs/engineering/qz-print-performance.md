# QZ Tray continuous printing qualification

The QZ Tray route uses a bounded, workstation-tab FIFO: the next pair of PDFs is prepared while the current paper and sticker jobs are being acknowledged. Only one prepared/rendering batch is allowed ahead of the current submission, and both PDFs must pass their original native-render and printer checks before the batch can be sent. Bulk labels remain grouped in one PDF per printer. QZ signing, 300 DPI lossless output, sizes, priority assignment, and the per-PC printer settings are unchanged.

Failures never trigger an automatic resend of a job with an uncertain acknowledgement. Already confirmed jobs are omitted from browser fallback. Blocked fallback batches stay queued in memory for the active company, and subsequent print notifications reoffer their retry action. A company switch prevents stale company printing; a printer mapping or mode change stops automatic submission of queued old settings.

## Local evidence, 2026-12-24

- Node isolated test of the actual queue, preparation/submission modules and signed QZ adapter against two simulated printers: six batches, 24 print requests across serial and pipelined runs, 25 verified RSA signatures including discovery; about 1.39 s serial vs 0.85 s pipelined (39% less elapsed time). Simulated rendering delay was 95 ms and simulated QZ acknowledgement delay was 110 ms. These figures are not physical printer throughput.
- Headless Chromium with native PDF encoder: warmed and cold A4/sticker raster hashes identical at 300 DPI, paper stock 210 x 297 mm and sticker stock 76.2 x 50.038 mm; three queued two-label pairs produced 12 correct PDF pages. Verified company/version cache fencing, no leftover render frames, and FIFO submissions.
- Local routing smoke with simulated printer/renderer and browser windows: confirmed no popups on success, no duplicate acknowledged jobs during partial failure, manual-only retry of uncertain sticker, blocked fallback surviving later success, and old-company cancellation.
- Added regression tests for bounded render-ahead, ordered failure delivery, missing acknowledgements, pre-submission guards and fallback retention.

## Factory workstation acceptance (after deployment)

1. Confirm QZ Tray is running and trusted. Keep the existing assigned paper and sticker printers.
2. Print one actual label pair, compare against known-good paper and sticker output, and scan both barcodes. Verify the priority letter/color and correct reference.
3. Print several consecutive authorized production batches. Confirm both printer queues receive every batch once, in click order, without dialogs.
4. Stop QZ Tray before a controlled print attempt. Verify browser fallback remains usable. If a printer disconnects during submission, inspect its queue first and manually retry only the missing job.
5. Compare time from click to first physical sheet and last sheet against the previous workstation timing. The driver, network, printer warm-up and rated output speed determine the remaining physical latency.
