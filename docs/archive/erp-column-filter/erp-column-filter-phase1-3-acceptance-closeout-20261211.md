# Phase 1–3 filtering acceptance closeout — 2026-12-11

**Engineering checkpoint, not unrestricted production certification.** The historical source-mapping backlog and shared adapter pilot are resolved. Comprehensive per-table runtime coverage and independent approval are distinct gates. No main merge, deployment, production configuration or data writes; no intentional CI dispatch.

## Verified commits
- `131bb8a7c83bc8a482889b5b047de235801ba832`, exact GitHub/local tree `7eccad338d14c12ee0ccd950b8f573d30608d7bd`: reconcile main `845415b8203fdddb24da954dd7a74de07598b086` (18 incoming files, no conflicts); restore the shared ExcelDataTable pilot; scope and validate factory stock query; correct selected phone card accessibility; add six pilot tests and three real Chromium scenarios.
- `14be13639638bc0f351aa7d51ca3253018b689bb`, exact tree `f0a78c2626faf4f33eb0481d108f0d9b09e6d80c`: test-only corrections. Keep withdrawal-directory cache discriminator and role in the expected key; receipt-export assertion verifies all URL parameters including existing timeZone=UTC; increase the axe afterEach limit to 120 seconds so the 2,000-row cap fixture receives the full accessibility scan. No accessibility rules or authorization checks removed.
- At the final code revision, main was 70 commits behind the candidate and the candidate was zero behind main.

## Phase 1 — historical path resolution and current census

[Historical reconciliation](../../operations/erp-column-filter-phase1-source-reconciliation-final-20261211.json) resolves all 567 unique original source paths associated with 701 distinct historical IDs. The original source/blob SHA-256 checks were retained. Status counts: 28 unchanged, 322 changed at the same path, 192 Git renames, 16 same exported component plus current caller traces, one recomposed previously excluded workflow, seven removed previously excluded renderers, and one split successor for the negative-stock dialog. No new exclusions. The ledger records per-path evidence and the staged merge tree used for that mapping. The negative-stock ID 45d46b688c52a5 remains a Phase 10 historical item; mapping it to its successor is not a change of phase or acceptance status. The seven removed components do not imply retirement of their related business workflows.

[Current AST census](../../operations/erp-column-filter-current-source-census-20261211.json) scanned 4,075 non-test frontend TS/TSX files; 488 recognized table-renderer candidate files, 568 call sites, 483 candidate files reachable by the static import graph rooted at App, 189 filter-marker files, 404 route-literal candidates. Ten renderer files outside the historical mapped paths have explicit source dispositions, linking to original IDs or identifying additional nested/shared mounts. These are AST candidates, not a count of distinct runtime tables, permissions or current coverage. The AST census is pinned to the staged source tree before the browser-test-only and fixture-only changes; its frontend production source is identical to the final verified code. Computed/custom routes and mount permutations still require individual review. The historical path-resolution gate is complete; independent whole-ERP table/column sign-off is not.

## Phase 2 — shared infrastructure

The intended actual app pilot had been replaced with toolbar controls during main integration. Factory Stock Query → selected item → In-hand by location now uses ExcelDataTable with explicit Location (text), Bales (number) and KG (number) raw accessors and complete loaded mode. The report query validates its arrays and finite location quantities, uses request cancellation and the company-read snapshot, and withholds data during stale/fetch/error/scope transitions. The location list is returned by the existing unpaginated company/product/location aggregate; no financial columns, export totals or posting data were changed. Shared card rendering uses aria-current for selected list items instead of the invalid aria-selected attribute. Desktop row semantics remain unchanged.

All three pilot fields were exercised in the desktop and phone UI harness and in Chromium desktop, portrait and landscape. Reset restores the original location rows and fixture totals. The shared loaded/server adapter tests, downstream filter contract tests, relevant permissions and regression suites pass as detailed below. Phase 2 implementation milestones and pilot have passing evidence; a release-wide all-consumer acceptance signature has not been inferred from the 189 source-marker files.

## Fresh execution evidence

| Check | Result |
| --- | --- |
| Disposable PostgreSQL schema | 75 migrations, clean catalog and no unvalidated constraints |
| Full TypeScript | Exit 0 on implementation and again on final fixture-only revision |
| Production build | Exit 0 on production source identical to final revision; server and runtime dependency checks passed |
| Shared adapter / pilot targeted | 35/35 across stock-query, data-table-excel and data-table files |
| Broad backend | 264/264 across 43 files (header conditions, filters, inventory, security/role scope, operator, canonical financial parity, retail catalog/sales and incoming main loading/scan coverage) |
| Broad frontend | Initial 612/615 across 77 files; three failing files subsequently all passed 36/36 after test-only corrections. All 615 selected cases have passing evidence across initial and targeted runs, not a single green full-suite run on the last commit. |
| Real Chromium | 9/9: six Combined Inventory cost-grant/viewport cases and three shared Factory Stock Query pilot viewport cases. Built app with synthetic read-only API fixtures, not live customer data. |
| Raw SQL and inline roles | Both exit 0; no outstanding scanner errors; source unchanged by final test-only fixes |

Two failures were reproduced on the unchanged previous candidate: employee withdrawal-directory test expected a shorter cache key, and the 2,000-row Retail variant report hit the test harness's 30s accessibility-hook timeout. The Retail receipt export test expected a URL without the timezone already supplied by the unchanged production implementation. The final fixture corrections strengthen the expected key/parameter contract and allow the complete existing scan to finish. All 36 tests in the three files passed after correction, no rules bypassed. No claim is made that every repository test ran.

## Phase 3 — scoped evidence and outstanding authority

The broad frontend selection covers the prior stock items/query, inventory and Combined Inventory, opening/closing stock, movement/history, transfer/revision, bale ledger, barcode/archive, purchase/sales, repair and export regressions, plus additional filter consumers. The prior 26-eligible/2-workflow-exclusion scope remains. The new browser cases verify the shared pilot and retain Combined Inventory device/grant coverage. This is not independent per-field, per-role and real-device verification of every eligible historical surface. The source census/traceability and passing suites are usable evidence for the remaining acceptance matrix, not permission to mark untested combinations complete.

**Release blockers:** independent complete mounted-table/column audit and approval; explicit all-consumer/per-column role/browser/export evidence for uncovered combinations; owner designation of the LAN site-wide operator deployment company. Do not infer or create that authorization. No new Phase 8 workflow work undertaken; the incoming main scan changes were preserved and included in targeted checks. Keep #3815, #3822, #3831 open unless their final acceptance gates are satisfied. The disposable environment was stopped.
