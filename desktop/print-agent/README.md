# HMD Print Agent — Windows workstation companion

This optional, separately installed tray application connects the HMD ERP label
renderer to an installed Windows paper printer and a sticker printer. It does
not replace QZ Tray, the existing ERP desktop application, or browser printing.
It has no stock, accounting, barcode/reference, or priority-scan write APIs.

## Build / install

From `main`, use a Windows x64 build machine with Node.js 24 or newer
and access to the repository's locked npm dependencies:

```powershell
cd desktop
npm ci
npm run test:print-agent
npm run build:print-agent
```

The free test installer is `desktop/dist-print-agent-test/HMD-Print-Agent-TEST-1.0.3.exe`.
Windows may show an unknown publisher. Follow your Windows security policy.
The test build has no publisher key and never downloads updates. Install a
keyed build manually to join the update channel. Both use the same workstation
identity, so install only one at a time. No CI or publishing is required.

### Local test before ERP deployment

On the printer PC, launch the installed agent and open http://127.0.0.1:17843/setup.
Choose two distinct printers and print A4 and sticker samples. Use A5 only when
the A5 stock is loaded. A5 prints two pages, the second has no barcode.
These fixed 300 DPI samples were rendered with the branch's branded label
renderer and synthetic artwork. The reference HMDTEST01 is for the local
barcode field only. No live ERP or Priority Scan entries are required.
Compare the priority letter D, check artwork, measure the media and scan both
labels separately. Save the report before refreshing the page. It includes
printer names and spooler responses. It cannot prove physical print quality.
No setup printer selections are applied to ERP.

### ERP acceptance

1. Install the Windows drivers for the A4/A5 printer and the sticker printer.
   Set the appropriate paper/media size and color capability in the driver.
2. Run HMD Print Agent Setup (once per Windows user). The agent normally starts
   with Windows; this can be changed in the tray menu. Its local setup opens
   only on first launch or on request.
3. In the HMD ERP, go to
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

## Owner-controlled release channel

The dedicated static site at https://hmd-print-agent-updates.onrender.com/
publishes only the output of desktop/agent-feed/build.cjs. It deploys manually,
with auto-deploy off, from the `feature/hmd-print-agent` branch. Keep that
branch: installer files are committed there and never to `main`. With no manifest, status.json says
inactive and there is no installable update. Do not deploy the ERP or change
its live configuration to release an agent. Verify the free workspace limits
before publication. A full update downloads approximately 116 MiB per PC.

1. The owner opens HMD-Signing-Setup.html locally in Edge or Chrome and
   completes steps 1 and 2 once. Keep the encrypted private JSON and its
   password offline and separate. No private file or password should be
   uploaded, checked in, placed on Render or copied to employee PCs.
   Share only HMD-PUBLIC.pem with the builder. Check its SHA-256 fingerprint
   against the tool output. The fingerprint covers the DER public key.
2. From desktop run `npm ci`, `npm run test:print-agent` and
   `npm run pinned:print-agent -- PATH_TO_HMD_PUBLIC_PEM` on the build machine.
   The current VERSION is the first release; no earlier build is needed.
   VERSION in print-agent/service.cjs is the version source.
   Use distinct version numbers for all subsequent releases. Verify the
   embedded key, installer name, SHA-256 and version for each build.
3. The first pinned installer must be installed manually on each PC, because
   the TEST builds have no trust anchor. Nothing needs publishing for it.
   For each later version, build it with the same public key. The owner
   verifies its installer hash through a trusted channel. In the local HTML
   tool unlock the existing key in step 2, select the exact EXE in step 3,
   enter the hash and sign. Only manifest.json needs to go back to the publisher.
4. From desktop run
   `node print-agent/stage-feed.cjs EXE MANIFEST TRUSTED_PUBLIC_PEM NEW_FOLDER INSTALLED_VERSION`.
   INSTALLED_VERSION is the release now on the PCs. Copy the new folder's
   manifest.json, publisher-public.pem and installer directory to agent-feed
   on the publishing branch, replacing all previous parts. Never
   include other files or use a staging folder containing signing material.
   Validate by running `node build.cjs` in agent-feed and check the rebuilt
   EXE hash. Publish the reviewed commit manually. Check the live status,
   signature and full downloaded hash before connecting pilot PCs.
5. With printing idle, use the tray's Check for updates. Confirm that
   Windows restarts the agent and displays the new version at /setup. Confirm that
   printer mappings and pairing survive. An unsuccessful install with the
   same version pair blocks automatic repeat launches. Inspect Windows logs
   and reinstall the verified version manually if necessary.

Update signing is independent of Windows Authenticode. This free path still
shows an unknown Windows publisher. Follow Windows security policy. Never
disable Windows security to run the agent. If the private key is lost, a new
key requires a manual install. Do not rotate the public key silently.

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
