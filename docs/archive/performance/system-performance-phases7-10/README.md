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

## Open items

- **Phase 6 hosted checks.** Every GitHub Actions run in the repository, on main as well as on this branch and unrelated ones, has ended in `startup_failure` before a runner was assigned. The last confirmed head is `77c224f`, and run 47427114947 never got a runner. No reruns were triggered while the block persists. Once runners start, rerun the failed workflows for the revision under verification (PR Checks, E2E, Security, mutation/recorder checks, Native Builds and Domain Contracts) and leave the intentionally skipped Bots workflow alone.
- **Backend architecture lane.** It needs the disposable PostgreSQL service that CI provides, so it was not run locally. These changes are frontend-only.
- `scripts/verify-properties-unification.mjs` fails its first check ("posted payment deletion uses canonical authorization") on the baseline `43944b0` as well. The checks that read the files changed here pass.
- The dispatch batch scan and detail pages were not separately measured. The dispatch list route now renders Container Loadings, which is covered above.
