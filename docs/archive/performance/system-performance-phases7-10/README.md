# System performance audit — Phases 7–10

Recorded December 6, 2026. The work is stacked on PR #3656's verified head `77c224f948d0385ae8e2d921eb82ff4ecb26bbfb` and published on the side branch `feature/system-wide-performance-optimization-phases-7-10`. It is kept separate from the revision under Phase 6 hosted-check verification, so PR #3656's head is unchanged.

| Phase | Commit | Area |
|---|---|---|
| 8 | `fb0016f` | Ground Scan and Daily Scan |
| 7 | `dcd4c1a` | Stock Allocation V5 and Location Inventory |
| 9 | `43944b0` | Retail Inventory and Retail POS |
| 10 | `42e35b2`, `9cf32c7`, `5052d78`, `ab268d2` | Container Loading, Pending Loadings (Dispatch), Rental Payments, ERP Analytics Container Report |

## Method

Each area was measured with a Vitest + jsdom page harness (`tests/ui/pageHarness`) and the fake API serving the stated row counts. Where rows mount in chunks, `IntersectionObserver` is stubbed so only the chunk rendered at mount intersects, which is how a long page behaves in a browser. The same harness file was run against the baseline commit in a separate worktree and against the implementation, one after the other on an idle machine. The harness sources are archived in [harness/](harness/) as `.txt` files so the repository's type and lint checks ignore them.

The timings are jsdom wall-clock times on the cloud container. They are not browser frame times: compare before and after, not absolute values.

## Results

Each row pairs the baseline commit (the phase's parent) with the implementation commit, measured with the same harness. Raw results are in [results/](results/).

| Phase | Workload | Before | After |
|---|---|---:|---:|
| 8 | Ground Scan, 2,000 bales — per keystroke (median / p95) | 354 / 417 ms | 3.1 / 4.1 ms |
| 8 | Daily Scan, 2,000 bales — per keystroke (median / p95) | 283 / 338 ms | 1.9 / 2.7 ms |
| 7 | Location Inventory, 1,200 products — open location | 2,127 ms | 103 ms |
| 7 | Location Inventory — rows + cards mounted | 2,400 | 40 |
| 7 | Stock Allocation V5, 600 articles — mount / expand / collapse | 625 / 213 / 184 ms | 49 / 9.1 / 6.3 ms |
| 7 | Stock Allocation V5 — rows / cards mounted | 600 / 600 | 40 / 0 |
| 9 | Retail POS, 60 variants with photos — search keystroke | 21.5 ms | 5.1 ms |
| 9 | Retail POS — photos recreated per search; loading flash | 60; shown | 0; not shown |
| 10 | Container Loading, 700 bales — scan-field keystroke (median / p95) | 192 / 236 ms | 11 / 15 ms |
| 10 | Pending Loadings, 250 loadings — search keystroke | 280 ms | 28 ms |
| 10 | Pending Loadings — page mount (median of 5) | 558 ms | 673 ms |
| 10 | Rental Payments Log, 2,000 payments — mount | 2,562 ms | 179 ms |
| 10 | Rental Payments Log — search keystroke; rows mounted | 836 ms; 2,000 | 78 ms; 40 |
| 10 | ERP Analytics Container Report, 600 containers — open section (median of 3) | 1,275 ms | 103 ms |
| 10 | ERP Analytics Container Report — container rows mounted | 1,200 | 39 |

The Pending Loadings mount is about 115 ms slower after the change. Each of the 250 cards now has a memo wrapper; in exchange, every search keystroke is ten times faster.

Measured with no change made (median of 5 or 3 runs, implementation commit):

| Area | Workload | Result |
|---|---|---:|
| ERP Analytics account sections | 3,000 accounts — switch to Cash / Expenses / Liabilities / Assets | 78 / 22 / 108 / 86 ms (baseline 100 / 15 / 91 / 73 ms; the code is unchanged, so the difference is run-to-run variation) |
| Factory Overview | 600 bales pressed today, 200 containers in transit — mount | 223 ms, one-time, no per-keystroke work |
| Supplier Partner Reports | 120 profit splits — mount, including a 200 ms settle | 249 ms |

## What changed

### Phase 8 — Ground Scan and Daily Scan

The list, duplicate lookup and totals are derived once per server response (`deriveGroundScanList`, `deriveDailyScanView`) instead of on every keystroke. Duplicate checks use a map keyed by reference. The tables are memoised components with stable remove callbacks. Labels were added to icon buttons, the date input and the actions column header, which axe flagged.

### Phase 7 — Stock Allocation V5 and Location Inventory

Only the layout on screen is mounted (desktop table or phone cards). Rows mount in nearby 40-row chunks through `DirectoryChunks`, with Show all and Show nearby rows controls. Location Inventory's Print mounts every row before react-to-print copies the table, including from a phone. A focused-proforma link in V5 keeps every row mounted so it can scroll to its target. Footer totals are memoised and keep their original order of addition.

### Phase 9 — Retail Inventory and Retail POS

The current results stay on screen while the next search loads, through TanStack Query `placeholderData`, scoped to the same company and location. POS item rows are memoised against the cart, so unchanged photos are not recreated per search. A price override being typed survives switches between the desktop and phone layouts.

### Phase 10

- **Container Loading.** Bale grouping, totals and the proforma comparison are derived once per order response. Each article group is a memoised card, so typing in the scan field no longer re-renders every loaded bale.
- **Pending Loadings (Dispatch).** `/factory/dispatch-batches` now renders Container Loadings. Totals and groups are memoised, the list follows the search box through `useDeferredValue`, and each card is memoised on everything its body reads. The note editor gained its missing label.
- **Rental Payments Log (Properties, ERP and Factory rentals).** Rows mount in nearby chunks and the list follows the search box at a lower priority. Totals, counts and the Excel export use every matching payment. Both tables' action headers gained screen-reader text.
- **ERP Analytics Container Report.** Only the layout on screen is mounted and its rows mount in chunks. Supplier subtotals and grand totals are unchanged. The phone section selector gained an accessible name.
- **Measured with no change made:** ERP Analytics account sections, Factory Overview and Supplier Partner Reports (figures below).

## Verification

- `npm run lint`: 8,328 files, 0 errors, 0 warnings. `npm run audit:lint-ratchet`: clean.
- `npm run audit:ui-unification`: ratchet verified across 3,906 files, no growth.
- `scripts/verify-program7d-accessibility-responsive.mjs`: verified. The i18n contracts (`vitest.config.i18n-contracts.ts`) pass 13 of 13.
- File-line policy: 15 of 15 checks pass, and every changed source file is at or under 300 lines.
- `tsc --noEmit`: clean. Prettier: clean on every changed file.
- Architecture regression, frontend lane, at `ab268d2` against the frozen baseline `2aa6486`: 18 files, 151 tests passed, protected artifacts unchanged ([results/architecture-frontend-lane.json](results/architecture-frontend-lane.json)).
- Related suites, frontend config unless noted:
  - Phase 8: 21 files, 419 tests
  - Phase 7 (Location Inventory and stock): 52 files, 878 tests
  - Phase 9 (retail): 13 files, 62 tests
  - Phase 10 loading and dispatch: 27 files, 577 tests
  - Phase 10 analytics: 6 files, 410 tests, plus 9 node-side tests
  - Phase 10 rentals: 4 files, 21 tests, plus 8 node-side tests
- New regression tests:
  - `tests/ui/factory/loading/scan-keystroke-work.test.tsx`
  - `tests/ui/factory/stock/location-inventory-large.test.tsx`
  - `tests/ui/factory/stock/allocation-large.test.tsx`
  - `tests/ui/pos/retail-pos-search-and-layout.test.tsx`
  - `tests/ui/retail/retail-inventory-filter-loading.test.tsx`
  - `tests/ui/factory/loading/container-loading-keystroke-work.test.tsx`
  - `tests/ui/factory/loading/pending-loadings-large.test.tsx`
  - `tests/ui/properties/rental-payments-large.test.tsx`
  - `tests/ui/analytics/container-report-large.test.tsx`
- The POS search, Retail Inventory, Container Loading and Pending Loadings regression tests were confirmed to fail without their fixes.

## Follow-up — dispatch pages and the Pending Loadings mount (December 10, 2026)

Two items from the first Phase 10 pass were closed on top of main `95bb777`: the dispatch batch scan and detail pages, which had not been measured, and the slower Pending Loadings mount.

Measured with [harness/dispatch-followup.harness.tsx.txt](harness/dispatch-followup.harness.tsx.txt), same method as above (jsdom, `IntersectionObserver` stubbed so only the chunk rendered at mount intersects). Raw results: [results/dispatch-followup-before.json](results/dispatch-followup-before.json) and [results/dispatch-followup-after.json](results/dispatch-followup-after.json).

| Area | Workload | Before | After |
|---|---|---:|---:|
| Dispatch ride scanner | 800 bales on the ride — scan-field keystroke (median / p95) | 173 / 267 ms | 3.7 / 7.7 ms |
| Dispatch ride scanner | Page mount; bale rows mounted | 1,009 ms; 791 | 228 ms; 40 |
| Dispatch batch detail | 850 audit scans — open Scanned Bales; rows mounted | 338 ms; 841 | 71 ms; 40 |
| Dispatch batch detail | Add Truck Ride keystroke with Scanned Bales open (median / p95) | 98 / 160 ms | 10 / 12 ms |
| Pending Loadings | 250 loadings — page mount to first screen (median of 5); cards mounted | 908 ms; 250 | 215 ms; 40 |

The Pending Loadings "before" figure is this container's full mount on main (the change measured as 673 ms in the first pass, on a different machine). The "after" figure waits for the cards on the first screen, since the rest now mount as they near the screen.

### What changed

- **Dispatch ride scanner** (`/factory/dispatch-batches/:batchId/rides/:rideId/scan`). The ride's live scans, weight and value totals, and proforma progress are derived once per server response (`deriveDispatchRideScanView`; proforma lookups use a map). The scanned-bale table and the proforma sidebar are memoised components, so typing in the scan field re-renders neither, and the table's rows mount in nearby 40-row chunks with a Show all control.
- **Dispatch batch detail** (`/factory/dispatch-batches/:id`). The Scanned Bales table is memoised on the audit response and mounts rows in chunks, so typing in the Add Truck Ride, Reopen or invoice-date fields no longer re-renders every scan.
- **Pending Loadings.** Cards mount in nearby chunks. `DirectoryChunks` gained an optional `itemWeight`: each customer group counts as the cards it shows (one when collapsed), so a chunk closes on a whole group and one customer's group is never split. Callers that pass no weight behave exactly as before. Totals still come from every pending loading.
- New regression tests, each confirmed to fail without its fix: `tests/ui/factory/loading/dispatch-batch-large.test.tsx` and a long-page case in `tests/ui/factory/loading/pending-loadings-large.test.tsx`.

### Verification

- Related suites: `tests/ui/factory/loading`, `tests/ui/properties`, and the large-list tests for Accounts, Location Inventory, Stock Allocation V5 and the Container Report: 34 files, 260 tests passed. Another 29 frontend files that render these pages or `DirectoryChunks` users passed. The one failure, `client/src/styles/factory-unified-theme-rendering.test.ts`, also fails on main without this change.
- ESLint and Prettier: clean on every changed file. `tsc --noEmit`: no errors in changed files. The two errors it reports (`client/src/app/PropertiesRoutes.tsx`, `client/src/pages/daybook/DaybookVoucherPreview.tsx`) are on main.
- `audit:file-lines`, `audit:ui-unification`, `audit:layering-debt` and `audit:architecture-census` report the same findings with and without this change. None names a changed file. `audit:god-files`, `audit:ux-consistency` and `audit:source-text-assertions` pass.
- Hosted GitHub Actions did not run: every run in the repository still ends in `startup_failure`. This follow-up was merged without hosted checks, at the owner's request.

## Open items

- **Hosted checks.** GitHub Actions has not started a run since December 5, 2026 (re-checked December 10). Every run ends in `startup_failure` with the path `BuildFailed` and no jobs, including Dependabot's update runs, which do not use this repository's workflow files. All 12 workflow files pass `actionlint`. The cause is at the account level (Actions billing or spending limit, or the Actions policy), and only the account owner can fix it in the GitHub settings. Once runs start, rerun PR Checks on main.
- ~~**Backend architecture lane** was not run.~~ Run locally on December 10, 2026, at main `2a3e110` against a disposable PostgreSQL 16 database (CI uses 18), migrated and verified with the CI commands and environment. 58 suites, 501 tests pass ([results/architecture-backend-lane.json](results/architecture-backend-lane.json)). The frontend lane at the same commit: 18 suites, 152 tests ([results/architecture-frontend-lane-2a3e110.json](results/architecture-frontend-lane-2a3e110.json)). Getting there needed three repairs, none in application code. (1) The frozen baseline moved from `a344f6d` to `2a3e110`, because `config/route-manifest.json` had grown with routes merged since December 6; both characterization snapshots are byte-identical. (2) The FX valuation fixture now calls routes inside the tenant database scope the request middleware sets in production, and its fake response has Express's `res.locals`. (3) The PO charge-edit test's database mock answers the protected cutover-history lookup added in #3708. Each failure came from code merged while hosted CI was down.
- ~~`scripts/verify-properties-unification.mjs` fails its first check.~~ Fixed December 10, 2026. The safeguards were all still in place; four checks had drifted from the code. Two matched `requireAuth, requireRentalDeletePermission` as one line, but Prettier now wraps the guards onto separate lines. Two looked for code that had since been renamed or moved: the payment filters' `effectivePeriod` became `filters.period`, and the sidebar's `pinnedIconsByPath` was replaced by the shared `usePinnedOrder`, which still keys each pinned icon by its route. The checks now ignore line breaks between guards and read the current code. Each one was confirmed to fail when its safeguard is removed. All 27 pass. The script is not run in CI, only through `npm run verify:properties-unification`.
- ~~The dispatch batch scan and detail pages were not separately measured.~~ Measured and fixed in the follow-up above.
- ~~The Pending Loadings mount is about 115 ms slower after the memo change.~~ Fixed in the follow-up above: cards mount in nearby chunks.
