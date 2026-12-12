# Phase 1–3 runtime verification continuation — 2026-12-11

**Status: engineering verification substantially advanced; not release-certified.** No CI, merge into main, deployment, production database access or production configuration changes. A disposable Ubuntu sandbox ran Node 24.24.0, npm 11.21.3 and PostgreSQL 18.7 on a local Unix socket. The final tested code tree was `46d3a64bf2ed86e5aa0ffdaf925f16c97cd309d6`, identical to GitHub commit `9cb88cd931f6a2f07798f8ae1d8671fcf21acf9c`. Incoming main remained `0588eaa18c69168adb5840ecc6c276fca28167c2` at the start of the pass.

## Changes
- `0d31ddc735a87f86be83ef267057c5841c1cc760`: remove duplicate sales-report detail import after merge; original build failed parsing this import; build passed after correction and 20 affected sales detail UI cases passed.
- `1c8e88d51c65a38889bb9da17a5c7cb09b07b555`: fix six compiler diagnostics across four files (restore OTW type import, type recursive SVG arc, normalize absent GC movement result to undefined, type enriched proforma row array). Two of the files were identical to main before this change; no accounting formula, query authorization, or monetary visibility logic was changed.
- `cb9daebfc6446ca6f0ec094729cbb3d325cacca1`: restore overall and period comparison controls; complete period count required; each filtered row retains period identity by flattening row spans when rules are active. Only Metric and Period labels are eligible, not heterogeneous side values or monetary/rate facets. Original exports and report values stay full-scope. Two new tests failed before the implementation and passed after; all eight comparison/stock-flow tests passed.
- `9cb88cd931f6a2f07798f8ae1d8671fcf21acf9c`: Combined Inventory preview must have valid page metadata and an array of the expected length; unique preview query key, cancellation signal, malformed-response refusal and loading/error navigation preserved. OTW drilldown expectations updated to check the intentional supplier, rate and total cost columns. All 13 OTW UI/export tests passed on rerun.

## Completed verification

| Check | Evidence |
| --- | --- |
| Exact final code tree | Local git write-tree equals GitHub tree above. |
| Full application TypeScript | `GOMAXPROCS=2 GOGC=100 GOMEMLIMIT=6500MiB npm run check -- --singleThreaded`: exit 0 on final tree. Single-threaded mode changes resource use, not included sources/typecheck strictness. |
| Production artifact build | `npm run build`: exit 0 on final tree. Client, server bundle, preload files, runtime dependencies and registry checks passed. Existing Vite ineffective dynamic-import warning remains. |
| Disposable database schema | `MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate` and `npm run db:verify`: 75/75 migrations, catalog missing/changed/extra empty, zero unvalidated constraints. |
| Sales report detail frontend | 20/20 in two files (ordinary and ZMW). |
| Comparison/stock-flow frontend | 8/8 in stock-in-sales-column-filters.test.tsx (includes earlier six; two new). |
| Expanded stock/inventory/report frontend | First run: 110/112 in 13 files. After fixing the two OTW failures, 13/13 in the two OTW files (one new test); the other 11 files' 100 tests passed before the narrowly scoped OTW correction. Combined evidence 113 passing cases across those two runs, not one final full-suite run. |
| Focused backend/database | 25/26 in seven files: broker visual statement 5, production-value batched reads 1, offline operator status 3, offline pause/resume 5, pressing history 3, stock-item headers 5, stock-value readers 3/4. The new opening-stock company isolation test passed. |
| Prior verification | Previous committed checkpoint 5c32cbc reported 58 frontend + 67 unit/policy tests passing. Historical evidence, not rerun in full here. |

Expanded UI files: inventory repair; OTW and OTW export; stock period export; location inventory dialogs, groups, phone and all-stock; stock item list; stock query directory; stock transfer list; Net Profit details visibility; Factory proforma pricing access. Run with `npm run test:frontend -- --maxWorkers=2 <files>`; OTW retest used one worker. Backend selection: tests/{offline-operator-status-http,broker-visual-statement-exact,production-value-report-batched-reads,stock-value-readers,offline-operator-sync-control,pressing-history-column-filters,stock-item-header-filters}.test.ts.

## Baseline failure isolated (do not bypass)
The existing stock valuation parity test `equal stockValuation (total_value, the one location policy, negatives not subtracting)` is still red. Reproduced on the exact unchanged pinned main in a separate migrated disposable database:
1. Empty fixture database allocates company ID 1, reserved by the GC–LSHI report. Both candidate and main fail with “GC–LSHI ledger could not be uniquely verified”.
2. On rerun with an ordinary subsequent company ID, both fail in the unchanged `readPropertiesCutoverOtw.ts` query. PostgreSQL logs on both DBs confirm `app.current_company_id is required for tenant data access`. The query parses successfully. This is a pre-existing fixture/internal tenant-context issue; not evidence of filter regression or production disclosure. No tenant guard was disabled, no financial calculations were changed, and the failing baseline test was not deleted/skipped.

## Remaining gates
- Repair/verify the baseline Net Position tenant-context and reserved fixture ID issue through the canonical authorized scope; rerun the full financial parity test. The two baseline errors remain blockers, not accepted failures.
- Complete the per-column/role/export/mobile audit across all 26 eligible Phase 3 surfaces; source wiring and targeted tests do not constitute a full coverage certificate. In particular, inspect expanded OTW container detail's desktop/mobile filter-state parity (two responsive renderers currently mount separate menu state), authorized cost facets and complete-data proof, barcode manager, archived stock groups and revision drilldowns. Verify all applicable server page/facet counts and workbook parity.
- Resolve the historical Phase 1 inventory and independent evidence reconciliation; the Phase 8 loading comparison/bale inspection UI design remains separately owned. LAN site operator deployment-company approval still requires the owner; do not invent a company ID.
- Complete applicable wider backend/real browser and permission/raw-SQL audit suites; no CI, merge or deploy before acceptance. Issues #3815, #3822 and #3831 remain open.

Sandbox resources were bounded and stopped after verification. No production data was accessed.
