# Mobile audit — ERP-FACTORY-SYSTEM

Scope: responsive web on phones/tablets, PWA, Capacitor Android/iOS shells.
Method: read-only static analysis of `client/src` (2,344 non-test `.tsx`, 373,590 lines; `i18n/`, `training/`, `__tests__/` excluded), the native projects, the service worker, the verify scripts, and the already-present `dist/public` build (generated 2026-12-09 04:16; I did not build). Nothing was run in a browser or on a device, so every runtime claim is marked "unverified on device" where it depends on WebView/Safari behaviour.
Scripts and raw output: `/tmp/claude-0/s/748928416110/scratchpad/mobile/` (`scan.mjs`, `tables.mjs`, `inputs.mjs`, `dlginputs.mjs`, `bp.mjs`, `graph.mjs`, `off2.mjs`, `scan.json`, `offenders.json`, `hover.txt`).

## Score: 58 / 100

| Area | Weight | Score | Why |
| --- | --- | --- | --- |
| Responsive web | 30 | 21 | One responsive UI built on strong shared primitives. Only 42% of kit tables have a phone card layout, and about half of ERP routes were never phone-certified. |
| Touch ergonomics | 20 | 14 | 44px floor, 16px inputs, keyboard-safe sheets and hover-reveal are handled centrally. Numeric keyboards, dialog inputs and landscape safe areas are not. |
| PWA | 15 | 9 | Careful update and stale-asset recovery, and no API caching. No precache of the JS shell, thin manifest, no iOS splash or install UX. |
| Native shells | 20 | 5 | The projects exist but camera, back button, export/print and iOS sessions are unhandled; no binary is ever built in CI; version is still 1.0 (1). |
| Verification | 15 | 9 | Real-browser harnesses exist and are good, but Chromium-only, mostly manual, and thin in CI. |

## (a) Metrics per module

Module = path prefix under `client/src/pages/` (`erp` = everything in `pages/` not listed separately). Commands: `node scan.mjs`, `node tables.mjs`, `node inputs.mjs`.

| Module | .tsx files | Kit `<Table>` instances / with `mobileLayout="cards"` | Files with a table and no phone variant (kit) | Raw `<table>` files / no phone variant / no scroll wrapper in file | Files with ≥8 header cells and no phone variant | Fixed widths >360px (unprefixed) | Unprefixed `grid-cols-N` (N≥3) | `type="number"` inputs / without `inputMode` | Small icon buttons (≤28px classes) | `text-[8–10px]` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| erp | 683 | 137 / 31 | 63 | 60 / 47 / 9 | 25 | 25 | 16 | 71 / 70 | 15 | 10 |
| factory | 876 | 149 / 96 | 46 | 73 / 60 / 11 | 18 | 43 | 23 | 160 / 146 | 39 | 28 |
| properties | 63 | 1 / 0 | 1 | 7 / 4 / 0 | 2 | 0 | 1 | 12 / 12 | 1 | 3 |
| retail | 72 | 0 / 0 | 0 | 18 / 15 / 0 | 3 | 8 | 2 | 5 / 5 | 0 | 5 |
| pos | 94 | 10 / 2 | 4 | 5 / 5 / 5 | 0 | 4 | 2 | 9 / 5 | 5 | 4 |
| payroll | 48 | 10 / 4 | 5 | 0 / 0 / 0 | 0 | 0 | 1 | 21 / 20 | 0 | 0 |
| settings | 134 | 14 / 1 | 9 | 7 / 6 / 1 | 1 | 4 | 8 | 6 / 6 | 7 | 4 |
| supplier-partner | 8 | 0 / 0 | 0 | 0 | 0 | 0 | 0 | 1 / 1 | 0 | 0 |
| shared components | 261 | 14 / 6 | 8 | 18 / 17 / 4 | 4 | 8 | 23 | 50 / 49 | 15 | 1 |
| **Total** | 2,344 | **336 / 141 (42%)** | 136 | 189 / 154 / 30 | 53 | 92 in 79 files | 76 in 41 files | **336 / 314 (93%)** | 83 | 55 |

How to read the table columns:
- "No phone variant" means the file has none of: `mobileLayout`, `useMobileCardTable`, `md:hidden`/`sm:hidden`/`max-sm:`/`phone-land:`, `useErpPhoneLayout`, `useIsMobile`, `ErpMobileRecord*`, `ResponsiveDataList`. It is a file-level heuristic; a parent file may supply the variant.
- The kit `<Table>` always renders its own horizontal scroll region (`components/ui/table.tsx:141-171`), so "no phone variant" there means sideways scrolling, not clipping.
- The 30 raw-table files "with no scroll wrapper in file" include print and image-capture templates (false positives) and files whose parent wraps them.

Cross-cutting counts:

| Metric | Value | Command / source |
| --- | --- | --- |
| Files named `*Mobile*` / `*Phone*` (non-test, non-i18n) | 64 (9 are CSS, ~14 shared primitives/hooks, the rest page-level phone components) | `find client/src -iname "*mobile*" -o -iname "*phone*"` |
| `useErpPhoneLayout` users | 24 files | grep |
| `useIsMobile` users | 8 files | grep |
| JS breakpoint literals | 1 (`window.innerWidth >= 640`, `pages/factory/useFactoryPriceListState.ts`); everything else goes through `lib/breakpoints.ts` | `bp.mjs` |
| Distinct CSS `@media` width values | 26: 767px ×16, 640px ×15, 639px ×12, then 720/1050/1023 ×3 and 20 one-offs (380, 390, 420, 540, 600, 680, 760, 780, 900, 950, 1120, 1180, 1200, 1250, 1260, 1380, 1500…) | `bp.mjs` |
| User-agent / platform sniffing | 6 files (top bar, shortcuts, push control, AI command centre, login, voucher shortcuts) | `bp.mjs` |
| Hover-revealed controls | 48; 46 have a touch path or stay partly visible (`touch:` variant, `@media(hover:none)`, focus-within); 2 do not | `hover.txt` |
| `onMouseEnter/Leave/Over` | 6 | `scan.mjs` |
| `onContextMenu` / `<ContextMenu>` | 0 | `scan.mjs` |
| HTML5 drag reorder | 15 files; 7 have button alternatives, 8 do not (sidebar section order, ERP nav sheet, factory invoice rows, screen feed) | grep `draggable\|onDragStart` |
| Text-like inputs | 1,452; `autoComplete` set on 42 (2.9%); `type="tel"` 3, `type="email"` 5; `inputMode` decimal/numeric on text inputs 45 | `inputs.mjs` |
| Inputs inside dialog/sheet/popover markup | 491; 23 (21 files) carry an explicit `text-xs`/`text-sm` | `dlginputs.mjs` |
| `h-screen` / `min-h-screen` classes | 14; literal `100vh` in layout 2 (`FactoryPosProductBrowser.tsx:62`, `FactoryPosCartTable.tsx:140`); the app otherwise uses `--app-viewport-height` (dvh with svh/vh fallback) | grep |
| `safe-area` references | 38 lines; root padding applies only at ≤767px (see M-06) | grep |
| Export / print call sites | `XLSX.writeFile` 59 in 50 files; `.download =` 15 files; `window.print()`/`.print()` 65 in ~43 files; `window.open(` 58 in 42 files, 25 of them `window.open("")` print pop-ups | grep |
| Native-platform branches in the client | 1 (`pages/useLoginFormState.ts:52`, biometrics) | grep `isNativePlatform` |
| `navigator.share` / `@capacitor/filesystem\|share\|browser\|camera\|app\|keyboard\|status-bar` imports | 0 | grep |
| Route inventory (repo's own `discoverDuoRouteInventory`) | ERP 106 static + 19 parameterised; Factory 120 + 28; Properties 43 + 11; POS 15 + 4; Retail 12 + 1; Supplier Partner 9 = 368 | `scripts/lib/iphone-duo-route-inventory.mjs` |
| Payload (existing `dist/public`) | Before login: 43 JS files 1,429 KB raw / 416 KB gzip plus 742 KB CSS (83 KB gzip). ERP shell graph: 2,310 KB raw / 616 KB gzip. Non-English translator chunk: 2,241 KB raw / 611 KB gzip. All JS: 563 files, 21.7 MB raw | `graph.mjs` (matches the coordinator's independent 2.17 MB / ~501 KB gzip first-page figure) |

### 30 worst responsive offenders (file:line)

All are "sideways scroll or squeezed on a 360px phone, no phone layout", unless noted. Print and image-capture templates were removed from the list by hand.

| # | File:line | Module | Evidence |
| --- | --- | --- | --- |
| 1 | `components/financial/CostCenterReportsTables.tsx:27,59,88,114` | accounting | 4 raw tables, `min-w-[700px]`/`[640px]`/`[500px]`, 22 header cells |
| 2 | `pages/retail/RetailVariantReports.tsx:212,251` | retail | 2 raw tables `min-w-[900px]`, 20 header cells |
| 3 | `pages/factory/production-raw-stock/FixedProductionPlannerDialog.tsx:190` | factory | raw table `min-w-[1470px]` inside a dialog |
| 4 | `pages/factory/FactoryInsuranceCardSection.tsx:127` | factory | `<Table className="min-w-[1140px]">` |
| 5 | `pages/StockInSalesReportComparisonSection.tsx:109,195` | erp | `min-w-[850px]`, `min-w-[820px]` (documented as a matrix) |
| 6 | `pages/factory/FactoryLoadingDispatchCompareCardSection.tsx:144` | factory | raw table `min-w-[900px] text-xs` |
| 7 | `pages/factory/PressingHourlyTargetsTable.tsx:76` | factory | raw table `min-w-[840px] text-xs` |
| 8 | `pages/factory/FactoryLocationInventoryProductTable.tsx:237,289` | factory | inline `minWidth: "820px"` |
| 9 | `components/financial/useCostCenterReportsState.tsx:234` | accounting | raw table `min-w-[780px]`, no wrapper in file |
| 10 | `pages/factory/FactoryFinalizedSaleReturns.tsx:195` | factory | raw table `min-w-[780px]` |
| 11 | `pages/retail/RetailSupplierImportHistory.tsx:108,241` | retail | `min-w-[640px]`, `min-w-[790px]` inside a dialog |
| 12 | `pages/factory/CustomerLoadingHistoryDialog.tsx:46` | factory | `min-w-[760px]` inside a dialog |
| 13 | `pages/factory/factorystockallocationv5/components/ContainerPlannerReconciliation.tsx:240` | factory | `min-w-[760px]` |
| 14 | `pages/factory/FactoryLoadingDispatchArticleComparison.tsx:39` | factory | `min-w-[750px] text-xs` |
| 15 | `pages/factory/FinalizedSaleReturnImport.tsx:129` | factory | `min-w-[720px] text-xs` |
| 16 | `pages/factory/FactoryStockQuerySalesPanel.tsx:112` | factory | `min-w-[700px]` |
| 17 | `pages/factory/FactoryLoadingDispatchBaleManifest.tsx:53` | factory | `min-w-[690px] text-xs` |
| 18 | `pages/factory/FactoryStockQueryWorkspaceSection.tsx:117,180` | factory | `min-w-[560px]`, `min-w-[680px]` |
| 19 | `pages/factory/PressingHistoryReportSection.tsx:80` | factory | `min-w-[680px]`, 13 header cells |
| 20 | `pages/OpeningStockDetail.tsx:80-81,144` | erp | `min-w-[560px]` + `grid-cols-7` rows (certified route `/opening-stock` lists; this is the `:groupId` detail) |
| 21 | `pages/ClosingStockDetail.tsx:94-95,136` | erp | `min-w-[420px]` + `grid-cols-5` |
| 22 | `components/OffloadDialogSpChargeFields.tsx:13,68` | erp (offload) | `grid grid-cols-12 gap-2` with amount input in `col-span-3` (about 76px wide at 360px) |
| 23 | `components/OffloadDialog.tsx:136` | erp (offload) | `grid grid-cols-12` charge rows in a dialog |
| 24 | `components/SpOffloadLandedCharges.tsx:73` | erp (offload) | `grid grid-cols-12`, `SelectTrigger h-8 text-xs` |
| 25 | `pages/settings/datatoolstab/SilentProductionDialogSectionContent.tsx:134,203` | settings | `grid grid-cols-12` rows in a dialog |
| 26 | `pages/containerverification/ComparisonCards.tsx:77` | erp | kit table, 17 header cells, no cards (parameterised route, not certified) |
| 27 | `pages/factory/FactoryInvoicesSection.tsx:52` | factory | kit table `text-xs`, 17 header cells, drag-only row ordering |
| 28 | `pages/factory/DailyScanContent.tsx:58,133` | factory (scan floor) | 2 kit tables, 17 header cells, no cards |
| 29 | `pages/BalanceRepair.tsx:139,197` | erp | 2 kit tables, 14 header cells (certified route; passes because wide tables are warnings) |
| 30 | `pages/StockEntryHistoryWorkerEntries.tsx:42,111` | erp | 2 raw `text-xs` tables, 11 header cells, no wrapper in file (parent wrapper unverified) |

Runners-up: `pages/MonetaryFxAccounting.tsx:84`, `pages/UnifiedRentalAccounting.tsx:102`, `pages/useHistoricalAccountingState.tsx:103`, `components/financial/UnifiedAccountingBudgetBridge.tsx:147` (the whole `/accounting/*` family is raw tables in `overflow-auto` boxes), `pages/factory/bale-stock-entry/RemoveFromStockTable.tsx:38`, `pages/settings/datatoolstab/SilentTransferValidationIssues.tsx:70`, `pages/AiValidationPage.tsx:170`.

## (b) Findings

### Native shells

**M-01 — Camera scanning cannot work in the Android or iOS app (critical for the native apps)**
- Evidence: `android/app/src/main/AndroidManifest.xml` declares only `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT`. `ios/App/App/Info.plist` has `NSFaceIDUsageDescription` only; no `NSCameraUsageDescription`, no photo-library key.
- Scanning uses `navigator.mediaDevices.getUserMedia` (`components/mobileBarcodeCameraSession.ts:160`, `pages/factory/pressingCameraSession.ts`, `pages/retail/RetailPhotoCamera.tsx`). Capacitor's `BridgeWebChromeClient.onPermissionRequest` asks Android for `CAMERA`, which is refused when the manifest does not declare it.
- `tests/mobile-shell-contract.test.ts:110-116` asserts the permission list is exactly those three, so the gap is locked in by a test.
- About 40 files consume the scanner (factory loading, dispatch, pressing, ground scan, daily scan, retail stock count, POS pickers).
- Impact: in the store app every scan flow shows "Camera permission denied. Allow access in your browser settings", and there is no setting to change. Users fall back to typing codes. Unverified on device; the manifest and plist facts are certain.
- Fix: add `CAMERA` (and `<uses-feature android:required="false">`), `NSCameraUsageDescription`, update the contract test, and reword the error for native. Effort: S.

**M-02 — Hardware Back exits the Android app (high)**
- Evidence: `package.json` lists only `@capacitor/core`, `android`, `ios`, `preferences` plus two biometric/secure-storage plugins. `android/capacitor.settings.gradle` includes no `capacitor-app`. `MainActivity.java` is an empty `BridgeActivity`. `grep onBackPressed node_modules/@capacitor/android/.../getcapacitor/` returns nothing; back handling lives in the uninstalled App plugin (`AppPlugin.java:52-59`).
- Impact: pressing Back in a dialog, a voucher form or three screens deep closes the app and loses unsaved input. Unverified on device.
- Fix: add `@capacitor/app`, wire `backButton` to close the top sheet/dialog, then history back, then confirm exit. Effort: S.

**M-03 — No native path for export, download, print or share (high)**
- Evidence: one `isNativePlatform` branch in the whole client (login biometrics). Zero imports of Filesystem, Share, Browser or a print plugin. Exports end in `a[download]` on a blob URL (`lib/downloadBlob.ts:20-30`, 59 `XLSX.writeFile` sites). Printing is `window.open("")` + `document.write` + `print()` (`lib/printDocument.ts:33`, 25 blank pop-up sites, 65 print calls).
- Android System WebView does not download blob URLs without a `DownloadListener` and does not implement `window.print()`; Capacitor adds neither. WKWebView has no download delegate in Capacitor either.
- Impact: in the apps, Excel/PDF export, statements, invoices and bale labels most likely do nothing or navigate the WebView away. Unverified on device; the absence of any fallback is certain.
- Fix: one `saveOrShareFile()` and one `printHtml()` helper that branch on platform (Filesystem + Share, native print), then route the existing helpers through them. Effort: M.

**M-04 — iOS app sessions depend on third-party cookies (high, unverified)**
- Evidence: the bundle is served from `capacitor://localhost` and calls `https://www.hmdinternationalgroup.com` (`client/.env.capacitor`). Auth is a cookie session; production sets `CAPACITOR_ENABLED=true` so the cookie is `SameSite=None` (`render.yaml:66`, `server/startup/sessionMiddleware.ts:49`).
- `capacitor.config.ts` enables neither `CapacitorCookies` nor `CapacitorHttp`, and `Info.plist` has no `WKAppBoundDomains`. WKWebView applies ITP to cross-site cookies. Android is fine: Capacitor calls `setAcceptThirdPartyCookies(true)` (`CapacitorCordovaCookieManager.java:15`).
- The only native-bundle test (`tests/e2e/mobile-shell/run.mjs`) runs Chromium at `https://localhost`, the Android origin; nothing exercises the iOS origin.
- Side effect on the web: every browser user's session cookie is `SameSite=None` in production, so CSRF protection rests on the origin guard and CSRF token alone.
- Fix: test sign-in on a real iPhone build; enable `CapacitorCookies`, or move native auth to a token in secure storage and return the web cookie to `SameSite=Lax`. Effort: M.

**M-05 — 17 URLs bypass the native API base (medium)**
- Evidence: the fetch patch prefixes only string inputs starting with `/` (`lib/queryClient.ts:95-97`). Not covered: 8 `<img src="/api/…">` (customer logos, barcode images, ticket attachments), 6 `<a href="/api/…">` template downloads (`POImport.tsx:62`, `ContainerBulkActions.tsx:44`…), 3 `window.open("/api/…")` (`CompanyCustomersDialogSection.tsx:158`, `FactoryPendingInvoices.tsx:190`, `factoryimport/utils.ts:32`), `sendBeacon("/api/user-presence/leave")` (`hooks/use-presence.ts:79`), `new EventSource("/api/screen-feed/…")` (`hooks/use-remote-control-session.ts:139`).
- Impact: in the apps these resolve against `https://localhost` and return the SPA shell or nothing: broken logos and barcode images, dead template links.
- The e2e check "no API call is sent to the WebView's own origin" only watches sign-in plus four seconds.
- Fix: an `apiUrl()` helper used for every non-fetch URL, plus a lint rule on `"/api/` string literals in JSX attributes. Effort: S.

**M-07 — The native apps are never built, versioned or released by CI (high)**
- Evidence: `.github/workflows/native-builds.yml` has four jobs: Electron shell, "mobile-shell" (Vite build opened in headless Chromium), Gradle wrapper checksum, and the Windows MSIX. No `gradlew assemble`, no `xcodebuild`, no `cap sync`, no emulator.
- `android/app/build.gradle`: `versionCode 1`, `versionName "1.0"`, `minifyEnabled false`. iOS: `MARKETING_VERSION = 1.0`, `CURRENT_PROJECT_VERSION = 1`. Signing reads an optional local `keystore.properties`.
- The API host is hardcoded at build time and there is no minimum-client-version check (the server sends `X-Build-Version`, nothing compares it to the bundle), so an old APK keeps calling a newer API indefinitely.
- App name is "ERP Warehouse" (`capacitor.config.ts`, `strings.xml`, `Info.plist`) while the web product is "Dakzo Systems". No status-bar, keyboard or splash plugin. `UIRequiredDeviceCapabilities` is still `armv7`. No deep links.
- Impact: whether an installable, current app exists is outside what the repo can show. The bundle is real (assets ship in the app, so the shell opens offline), but it is a web bundle in an unconfigured WebView.
- Fix: decide whether native apps are a product. If yes: CI job that runs `cap sync` and `assembleRelease`/`xcodebuild archive`, versioning from tags, a minimum-version gate, an Android emulator smoke. If no: remove the shells and return the cookie to `Lax`. Effort: L.

### Responsive web

**M-08 — "Certified" covers about half of ERP and none of its detail pages (high)**
- Evidence: `scripts/verify-erp-mobile-program.mjs:78-148` lists 69 entries, 61 unique paths. The repo's own inventory has 106 static and 19 parameterised ERP routes. 47 static routes are absent from the list, including all twelve `/accounting/*` pages, `/cost-centers`, `/tickets`, `/bulk-stock-correction`, `/supplier-returns`, `/intercompany/*`, `/item-market-analysis` (some of the 47 are aliases of hub tabs; not separated here).
- All 19 parameterised routes are absent: `/voucher-detail/:voucherId`, `/vouchers/:id/edit`, `/containers/:id`, `/offloads/:id`, `/ledger-monthly/:accountId`, `/stock-items/:id/history`, `/purchase-orders/:id/edit`. The script comment says "Parameterised routes use fixture ids"; the list contains none.
- Impact: the screens a phone user reaches by tapping a row (voucher, container, ledger month) are the ones with no phone evidence. Offenders 20, 21, 26 are examples.
- Fix: generate the route list from `discoverDuoRouteInventory()` and fail on unlisted routes; seed ids for detail routes as the Factory harness already does. Effort: M.

**M-09 — Wide tables: 58% of kit tables and most raw tables only scroll sideways (medium)**
- Evidence: 141 of 336 kit `<Table>` instances opt into cards. 154 of 189 files with raw `<table>` have no phone variant. 53 files have ≥8 header cells and no phone variant (ERP 25, Factory 18). The harness treats "wide table on phone" as a warning, not a failure (`verify-erp-mobile-program.mjs:399`), except Factory in strict mode.
- POS is excluded from card tables by design (`components/ui/mobile-card-table.ts:16`); Retail has 0 kit tables and 18 raw-table files.
- Impact: reports and reconciliation screens are usable but need two-axis panning at `text-xs`.
- Fix: make `mobileLayout` a required prop on the kit table (`"cards" | "scroll"`), so every table records a decision; convert the 53 widest first. Effort: L.

**M-10 — Phone layout is enforced by global CSS overrides with a history of collateral damage (medium)**
- Evidence: `styles/mobile/mobile-browser-compat-phone-fixes.css:56-60` wraps every `.flex.gap-2/3/4` row below 768px. `docs/ui/erp-mobile-program.md` records four separate regressions from that one rule (tablet column overflow, squeezed off-canvas sidebar, portalled sheets splitting into columns, `@apply` copying the selector). Other rules key on `[data-erp-route] button { min-width: 44px }` and on structure (`form > div:last-child:has(> button)`).
- 26 distinct CSS width breakpoints; `max-width: 640px` (×15) and `639px` (×12) are both used, so at exactly 640px `sm:` utilities and "phone" CSS apply together.
- Impact: new pages inherit behaviour nobody wrote for them; fixes tend to be more overrides.
- Fix: freeze the global rules, move behaviour into the primitives (`touch:`/`max-sm:` variants are already there), normalise CSS breakpoints to 639/767/1023. Effort: M.

**M-11 — Large lists render in full on phones (low)**
- Evidence: no virtualisation library. `hooks/useBoundedTableRows.ts` (12 files) windows fixed-height rows and is disabled in card mode (`pages/git-containers/ContainerTable.tsx:40-41`); the doc confirms "Bounded row rendering is disabled on phones".
- Impact: the weakest devices mount the most DOM. Statement cards page 100 at a time, other card lists do not.
- Fix: page card lists (the 100-per-page pattern already exists in `AccountStatementCards`). Effort: S per list.

### Touch ergonomics

**M-06 — Landscape iPhones get no safe-area padding; portrait gets it twice (medium)**
- Evidence: `index.html` sets `viewport-fit=cover`. The root padding for all four insets sits inside `@media (max-width: 767px)` (`styles/foundation/index-mobile-responsive.css:10,27-36`). A landscape iPhone is 844–932px wide, so left/right insets are never applied, while the app deliberately keeps the phone layout there (`phone-land:`).
- In portrait, `#root` pads `safe-area-inset-bottom` and the bottom nav pads it again (`components/ErpMobileBottomNav.tsx:120`, `PropertiesMobileBottomNav.tsx:100`).
- Impact: content and the first column sit under the notch in landscape; about 34px of dead space under the tab bar in portrait. Chromium emulation reports zero insets, so no harness can see either. Unverified on device.
- Fix: apply inline insets with the `phone-land` query; pad the bottom once. Effort: S.

**M-12 — Numeric entry gets the wrong keyboard on most fields (medium)**
- Evidence: 336 `type="number"` inputs, 314 without `inputMode`; 45 text inputs use `inputMode="decimal|numeric"`. `autoComplete` on 42 of 1,452 inputs; 3 `tel`, 5 `email`.
- Examples: `components/OffloadDialogSpChargeFields.tsx:16`, `components/BaleWeightEditDialog.tsx:86`, `components/DailyRateModal.tsx:145`.
- Impact: iPhones show the full number-and-symbols keyboard instead of the decimal pad for amounts, weights and quantities, which is most of what this ERP collects. `type="number"` also changes value on scroll/swipe and behaves inconsistently with comma decimals in French.
- Fix: a `NumericInput` primitive (`type="text" inputMode="decimal"`, locale parsing) and a codemod. Effort: M.

**M-13 — Inputs in dialogs can still trigger iOS focus zoom (low)**
- Evidence: the 16px rule is scoped to `#main-content` (`styles/mobile/mobile-browser-compat-layout.css:122-135`); dialogs, sheets and popovers portal outside it. 23 inputs in 21 overlay files set `text-xs`/`text-sm` (`pages/factory/FactoryContacts.tsx:129`, `pages/IntercompanyRequests.tsx:196`, `components/UserNotesPanel.tsx:274`). The base `Input` drops to `md:text-sm`, so every overlay input is 14px on a landscape phone.
- Fix: apply the 16px rule to `[role="dialog"]` and `[data-radix-popper-content-wrapper]` under `(pointer: coarse)`. Effort: S.

**M-14 — Label printing assumes two desktop pop-ups and fails silently (medium)**
- Evidence: `pages/factory/bale-stock-entry/StockEntryTab.tsx:174-177` opens two blank windows in one click, then posts the entry. `StockEntryPrinting.ts:84-85` does `if (stickerWindow) {…}` with no else. 25 `window.open("")` sites against 11 uses of the shared pop-up-blocked toast.
- Raw Zebra printing loads QZ Tray from `cdn.jsdelivr.net` at runtime (`lib/zebraPrint.ts:49`), a desktop agent that does not exist on phones.
- Impact: mobile browsers allow one pop-up per tap, so on a phone the stock entry saves and the sticker labels never print, with no message. Unverified on device.
- Fix: render both layouts into one print document (or a hidden iframe) and report a blocked window. Effort: S–M.

**M-15 — Remaining hover-only and drag-only controls (low)**
- Evidence: `pages/accounts/renderAccountTableRowGroup.tsx:200` and `pages/factory/factorystatusbuilder/components/StatusCellLinkMenu.tsx:42` reveal on hover with no touch variant. Drag-only ordering in 8 files (`components/sidebar/SidebarSectionGroup.tsx`, `pages/factory/factoryinvoices/InvoiceOrderRow.tsx`…).
- Fix: add `touch:opacity-100`; add move up/down buttons as `components/accounts/InlineOrderButtons.tsx` already does. Effort: S.

### PWA

**M-16 — Offline start is best-effort: the JS shell is not precached (medium)**
- Evidence: `client/public/sw.js:14-22` precaches `/`, the manifest and five icons. Hashed assets are cached only when fetched (`cacheFirstHashedAsset`, line 205) into a cache capped at 200 entries (line 23); the build has 563 JS files and the ERP shell alone needs 84.
- Impact: a phone that loses signal can reopen pages it visited recently; any route chunk not yet fetched returns 503 "Asset unavailable offline". The offline outbox and read cache (`lib/offline/`) therefore depend on what happened to be cached.
- Fix: precache the entry and shell graphs from the build manifest at install; raise or partition the cap. Effort: M.

**M-17 — Manifest and iOS install experience are minimal (low)**
- Evidence: `client/public/manifest.json` has name, `display: standalone`, `start_url`, `scope` and three icons; the same 512px file serves `any` and `maskable`. No `shortcuts`, `screenshots`, `orientation`, `lang` or `categories`.
- `client/index.html`: one `apple-touch-icon` (192px), no `apple-touch-startup-image`, no status-bar meta, one static `theme-color` (#0f172a) for both themes. No `beforeinstallprompt` handling anywhere (grep: 0), so there is no install prompt or "Add to Home Screen" guidance.
- Fix: a proper maskable icon, shortcuts for the four bottom-nav areas, iOS splash images, an install hint. Effort: S.

**M-18 — Background chatter on mobile data (low)**
- Evidence: `/api/build-info` is polled every 15 seconds while visible (`client/src/buildInfoWatch.ts`, fetch at `client/src/App.tsx:77`), plus a service-worker update check every 5 minutes, presence heartbeats and a WebSocket.
- Impact: 240 requests an hour keep the radio awake; in the native app the "new version" notice fires on every server deploy although the bundle cannot update itself.
- Fix: rely on the `X-Build-Version` response header and the WebSocket; poll at 5 minutes as a fallback. Effort: S.

### Performance

**M-19 — First load is heavy for phones, and doubles for French and Arabic (medium)**
- Evidence (existing build): 1,429 KB raw / 416 KB gzip JS in 43 files plus 742 KB CSS before the login form; 2,310 KB / 616 KB gzip to the first ERP screen; the non-English translator chunk adds 2,241 KB / 611 KB gzip (`build/viteBundleBudgetPlugin.ts:39-41` budgets it at 2,350 KB). So a French or Arabic user downloads about 1.2 MB gzip and parses about 4.5 MB of JS on first use.
- `client/public/labels/hmd-red.jpg` is 2.2 MB (the other label banners are 34–100 KB); `dakzo-icon-512-v2.png` is 263 KB.
- What works: budgets are enforced at build time, 187 lazy pages, heavy vendors (xlsx, exceljs, jsPDF, html2canvas, spreadsheet) are lazy, server compression is on, and the save-data / slow-connection hooks exist.
- Fix: split translation catalogues per language and per shell; split the 742 KB CSS by shell; recompress `hmd-red.jpg`. Effort: M.

### Verification

**M-20 — What the mobile checks actually prove**
- Of 24 mobile/responsive verify scripts, 8 drive a real Chromium through Puppeteer and 16 are source-text checks (`readFileSync` + `includes`). `verify-mobile-web-routing.mjs` (run in main certification and release) is entirely string matching, including assertions that other scripts and a doc contain certain phrases. `verify-dakzo-pwa-branding.mjs` checks PNG headers and manifest strings.
- `verify-erp-mobile-program.mjs` is a good harness: real sign-in, 7 viewports, 3 languages, overflow, header collisions, plus 14 workflow probes. Its limits:
  - Blocking failures are only document overflow, duplicate headers and header collisions. Wide tables, escaped elements, console errors and small targets are warnings (`classify`, lines 390-403).
  - The touch-target threshold is 24px, not 44px, and skips anything inside a table or popover (lines 344-350).
  - It measures the landing state of each route; dialogs and tabs are covered only by the 14 probes.
  - CI runs it nightly at one phone width (393px), English only, without `--workflows` (`nightly-training-audit.yml:713`). The "1,407 cases, 0 failures" result in the doc is a manual run.
- Factory: 72 static + 20 seeded routes of 148, at phone widths, on every PR, with strict tables. This is the strongest gate.
- Properties (54 routes, phone layout added in commit `fbd67227`, +343 lines): no phone-width harness of its own; `verify-properties-unification.mjs` has no browser. POS, Retail and Supplier Partner are covered only by the fold-device script, whose PR gate visits 9 routes at 466px and 626px.
- Engine: Puppeteer/Chromium only. No WebKit, no real device, no emulator. iOS-only behaviour (focus zoom, safe areas, pop-up limits, blob downloads, standalone PWA, ITP cookies) is untested everywhere. The "iPhone Duo" script is Chromium at foldable sizes.
- Native: see M-07; `tests/mobile-shell-contract.test.ts` checks file consistency and `tests/e2e/mobile-shell/run.mjs` checks sign-in from the Android origin.
- Fix: add a Playwright WebKit project for the top 20 routes; run the ERP sweep with `--workflows` at 360px nightly in all three languages; promote wide tables and <44px targets to failures with an allowlist. Effort: M.

## (c) What is good

- **One UI, not two.** There are no separate mobile routes. Phone behaviour comes from shared primitives: `Table mobileLayout="cards"` (DOM relabelling from headers, `components/ui/mobile-card-table.ts`), `PhoneSheetDialogs` (every dialog becomes a keyboard-aware bottom sheet in all four shells), `ErpMobileFilters`, `ErpMobileRecordCard`, `PageHeader`. Drift risk from duplicated mobile components is low.
- **Breakpoints are centralised in JS.** `lib/breakpoints.ts` defines the phone, mobile and card queries; only one stray `innerWidth` literal exists. Landscape phones are treated as phones through `(hover: none) and (pointer: coarse) and (max-height: 500px)`.
- **Touch basics are handled once, globally.** 44px minimum on buttons and inputs for `max-width: 767px` or coarse pointers, 16px input font inside the workspace, `touch-action: manipulation`, keyboard inset tracking (`useVisualViewportMetrics`), `dvh` with fallbacks, scroll padding under sticky action bars. 46 of 48 hover-reveals have a touch path. No right-click-only features.
- **The web scanner is well built.** Native `BarcodeDetector` with a bundled ZXing fallback (no CDN), a check that the native detector supports Code 128, torch control, track-ended and visibility handling, and an explicit manual-entry fallback.
- **The service worker is conservative with data.** `/api/*` is network-only with `no-store`; HTML is network-first; HTML returned for an asset URL is rejected; update never reloads a tab with unsaved work; stale-chunk recovery and a one-shot iOS update campaign are in place.
- **Mobile export on the web was thought through** (`lib/downloadBlob.ts`: anchor in the document, delayed revoke, PDF as octet-stream for iOS).
- **Bundle budgets fail the build**, and heavy libraries stay behind lazy boundaries.
- **Android hygiene:** `allowBackup="false"`, only the launcher activity exported, no cleartext, target SDK 36, credentials in secure storage rather than Preferences.

## (d) Priorities

1. Decide the fate of the native apps (M-07). If they stay: M-01, M-02, M-03, M-05 are about two weeks together; M-04 needs a real iPhone first.
2. Extend certification to all routes including detail pages, and add WebKit (M-08, M-20).
3. `NumericInput` primitive (M-12), safe-area fix (M-06), label pop-ups (M-14).
4. Card or explicit-scroll decision for the 53 widest tables (M-09).
5. Precache the shell and split translations (M-16, M-19).

## Not verified

- Anything that needs a device: WebView download/print behaviour, iOS cookie handling, notch overlap, pop-up blocking, focus zoom.
- Whether a parent component wraps the 30 raw tables flagged "no scroll wrapper in file".
- How many of the 47 uncertified static ERP routes are redirects to certified hub tabs.
- Whether store builds exist or are distributed; the repo holds no release artefacts.
