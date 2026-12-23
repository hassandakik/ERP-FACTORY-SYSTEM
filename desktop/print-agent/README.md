# HMD Print Agent — Windows workstation companion

This optional, separately installed tray application connects the HMD ERP label
renderer to an installed Windows paper printer and a sticker printer. It does
not replace QZ Tray, the existing ERP desktop application, or browser printing.
It has no stock, accounting, barcode/reference, or priority-scan write APIs.

## Build / install

From the separate feature branch, use a Windows x64 build machine with Node.js
and access to the repository's locked npm dependencies:

```powershell
cd desktop
npm ci
npm run test:print-agent
npm run build:print-agent
```

The installer target is `desktop/dist-print-agent/HMD-Print-Agent-1.0.0.exe`.
Use the company's Windows Authenticode signing setup for a distributed installer.
Do not bypass SmartScreen or security warnings. A real Windows packaging run and
hardware acceptance are required before general distribution. No CI workflow
was added or run for this feature.

1. Install the Windows drivers for the A4/A5 printer and the sticker printer.
   Set the appropriate paper/media size and color capability in the driver.
2. Run HMD Print Agent Setup (once per Windows user). The agent normally starts
   with Windows; this can be changed in the tray menu. Its local setup opens
   only on first launch or on request.
3. In the HMD ERP (on a branch/test environment supporting this feature), go to
   factory label **Print Settings → Automatic dual printer (HMD Print Agent)**.
4. Open local agent setup, generate the eight-digit code and enter it in ERP.
   Approve the browser's local-network permission for the trusted ERP origin
   if prompted. A browser that does not support/allow local network access may
   need to use QZ Tray or browser printing. Pairing is once per browser profile,
   not shared across machines or browser profiles.
5. Refresh printers, choose two distinct installed printers, save, and test
   each. A4 = 210×297 mm; A5 = 148×210 mm; sticker = 76.2×50.038 mm.
6. Use the existing print action. No browser print tabs or dialogs on successful
   agent printing. Driver-specific dialogs or paper mismatches must be resolved
   during acceptance. The ERP opens only outstanding labels via the existing
   browser fallback if printing fails. If the spool acknowledgment is uncertain,
   check the Windows printer queue and the physical outputs before manual print.
7. Select QZ Tray or Browser Print at any time. Existing QZ assignments and
   credentials are separate and remain untouched.

## Local security and limitations

- The service listens on 127.0.0.1:17843; exact Host and trusted ERP Origin
  checks, CORS, short-lived single-use pairing code with capped attempts,
  CSRF protection on local setup, and origin-bound bearer authentication.
  Production allowlist contains the HMD canonical/custom and existing Render
  origins only; local development requires running with `--dev`.
- Pairings are independent of ERP login and are revoked via Print Settings or
  the local tray setup. Do not pair shared, untrusted browser profiles. Pairing
  only grants local printer access. Token hashes and settings are persisted in
  the Windows user's app data directory; the browser stores its token locally.
- Only dimension-validated, bounded inline PNG pages and assigned printers
  are accepted. No arbitrary commands, external image URLs, HTML, file access,
  or raw printer-language API. Rendering and print options use a sandboxed
  hidden Electron window, 300 DPI raster images, no margin, 100% scale and
  single-sided output. Non-borderless printer hardware may have unprintable
  margins; physical tests must confirm exact size, clipping, scan readability
  and color.
- A durable job journal reserves IDs before spool submission and recovers
  interrupted jobs without automatic replay. Confirmed successful submission
  means accepted by the spooler, not guaranteed physical output. Jobs that
  failed before submission can fall back; ambiguous jobs require inspection.
  Driver status collection is advisory, and not every driver reports offline
  or paper-out reliably. Journal stores no label artwork.
- The companion is local and does not add a remotely callable business
  operation. Connector non-tool exclusion: workstation setup/printing is
  device-bound UI, not suitable for a remote HMD AI action.

## Signed updates (administrator release process)

Updates are disabled until a trusted Ed25519 publisher public key is embedded
at build time as `desktop/print-agent/publisher-public.pem`. Keep its private
key outside ERP, source control and employee computers. Use a dedicated offline
release key and the company's Authenticode credentials separately. New
releases must bump the companion VERSION and the package extraMetadata version
together. Sign the final installer (after Authenticode) and manifest with:

```powershell
node print-agent/sign-release.cjs 1.0.1 dist-print-agent/HMD-Print-Agent-1.0.1.exe C:\secure\publisher-private.pem manifest.json
```

Publish the installer and manifest at the approved HTTPS origin under
`/downloads/hmd-print-agent/` (versioned file and `manifest.json`).
The agent verifies the publisher signature, version, exact URL, download size
and SHA-256 before staging and again before launching; refuses redirects and
prevents new jobs during the idle update handoff. No production signing key
or download endpoint is provisioned by this branch. A signed update and
uninstall/upgrade test on Windows are deployment prerequisites.

## Acceptance checklist (physical workstation)

- Install/relaunch/restart Windows; tray and one-time browser pairing work.
- Independently configure printers on two Windows PCs/browser profiles.
- Print an actual A4 label; compare upper/lower logos, name placement, one
  barcode on the right, cut line spacing and reference with browser output.
- Print separate 3×1.97 inch sticker; check logo, no duplicate REF or pieces
  text, correct priority letter/color, and scan the barcode into Priority Scan.
- Verify A5, multi-bale pages, long article names, color/black-and-white driver
  behavior, no clipping, actual media measurements and no popup on success.
- Disconnect each printer and stop the agent; inspect error and fallback,
  confirm no duplicate paper if only the sticker fails.
- Restart during spooling; inspect journal/ambiguous outcome before retry.
- Switch back to QZ Tray and print both, then switch to Browser Print.
- Verify signed installer update with no print in progress; verify refusal
  of invalid signature/hash and upgrade during an outstanding job.
- Uninstall only HMD Print Agent; verify QZ and desktop ERP remain usable.

Automated portable checks cover protocol, logical routing, duplicate/restart
handling, exact print parameters (mocked Electron), update verification and
frontend fallback. They are not a substitute for the checklist above.
