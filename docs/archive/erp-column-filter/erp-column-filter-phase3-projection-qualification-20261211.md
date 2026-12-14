# Phase 3 projection qualification and remaining acceptance — 2026-12-11

**Engineering evidence only; not full Phase 1–3 certification.** Starting revision `e897a311a70aaa878127729775134cf246465789`. Main was `e885db91d149b47ea16eb69f232a14742d27474d`; the integration branch was zero behind it. This pass adds a test-only source change, not changes to production filter behavior, authorization, database records, workflows or posting.

## New executed evidence

The Vercel execution service refused further commands with HTTP 403 (not authorized) after creating a disposable checkout. Its stop operation was also refused. No CLI fallback was installed, and a direct repository checkout from the local environment failed DNS resolution. The created sandbox was nonpersistent with a 900,000 ms (15-minute) timeout; immediate shutdown could not be confirmed. No new PostgreSQL, full application build, browser or full-repository test run is claimed for this pass.

To continue without that service, seven production TypeScript source files were copied from the exact pinned GitHub revision and checked against their Git blob hashes:

| File | Exact blob |
| --- | --- |
| shared/columnHeaderConditions.ts | 15a40274eab55ebcea9b9a31bde05204037afb35 |
| shared/columnHeaderFilters.ts | dbb39ed9382424590fd61c0001743bb8f71c9cdc |
| shared/loadedColumnHeaders.ts | 6177513bbc62a5a2f1f1a64a89e865e46d7f500b |
| client/src/pages/stockItemDetailColumnHeaders.ts | a89262d68cfd8198e34e6a02ddaefe28592e84f8 |
| client/src/pages/stock-item-history/stockItemHistoryColumnHeaders.ts | 3ed98ef9a7b1d9b491a55a74e186a1853a0ff868 |
| client/src/pages/stock-in-sales-report/stockInSalesColumns.ts | a79460e18eb5c5d05ecf311f63eeff521556c933 |
| client/src/pages/stockotw/stockOtwColumnHeaders.ts | ff68ade67c85c69ec7610c601763ada0d5e5ba63 |

Local Node 22.16.0 and TypeScript 5.8.3 executed [the new projection suite](../../../tests/shared/phase3-projection-contract-matrix.test.ts) with Node's test runner in place of Vitest's describe/it and the verbatim pure defineLoadedTableColumns factory extracted from the source hook. React, component rendering and network requests were not exercised. The copied shared contracts, typed condition evaluator, loaded selection/sort/facet evaluator and all four projection modules were actual source, not reimplemented filter logic. The shared three modules passed standalone `tsc --noEmit --strict --target ES2022 --module commonjs`. The new test transpiled without diagnostics.

**67/67 cases passed**: 55 field/variant cases (44 distinct projection fields across nine historical table IDs; five repeated for daily vs monthly periods, six repeated for restricted vs authorized OTW), 11 exact field-allowlist cases and one blank/zero case. Each field case uses two independent expected raw values; verifies include/exclude, empty selection, equality, ascending/descending order, own facet, dependent facet and reset; and checks original input rows remain unchanged. The actual new file's local and GitHub blob hash is `fe46945b8fd3e19871e330c421e5b927ed7ed5f6`. This is direct pure-function test evidence, not proof of mounted UI, server permissions, or production export. The repository-native Vitest run and full typecheck still need to run against the added test file.

## Historical Phase 3 source/acceptance ledger

Original revision-4 audit: 28 IDs, 26 eligible surfaces and two prior workflow exclusions. The ledger records explicit source fields and evidence; conditional absence is not a new exclusion approved by the owner. Prior React and database evidence is retained at the revisions documented in the earlier closeout reports. New local cases are marked **PURE**, earlier direct component all-field cases **UI**, representative cases **REP**. All require remaining full permission/browser/export acceptance as applicable.

| ID | Current contract and protected fields | Evidence and concrete remaining check |
| --- | --- | --- |
| 6c9f4ef174b011 | Pending: barcode/status/created. Checkbox and actions are not data facets. | UI: all three, selection reset. Verify visible phone controls and selected-print/delete scope in authorized browser fixtures. |
| a18dcf3b90c36b | Used: barcode/status/created, filtered before display window. | UI: all three including zero-match; real phone and paging action checks. |
| eab059b103a0d4 | Combined item: name/group/OTW/in-hand/total/rate/value, plus group cards. Costs require both resolved grants. | UI plus earlier Chromium grant/viewport matrix and complete workbook checks. Add nonzero OTW/group-count differentiating fixture and final-revision browser rerun. |
| 9e574dae8ccfe0 | Applied repair: location/item/code/currentQty/expectedQty/difference/currentValue/expectedValue; last two conditionally included. Preview remains an unfiltered write-preparation workflow. | REP: server POST requires Admin; verify all eight on the completed applied result and refuse facets for incomplete/failed/preview responses; inspect restricted value rendering without changing repair operations. |
| c14f94fc2cd9f1 | Opening debug: ID/location/status/quantity/rate/value/updated. | REP: exact item match, original totals. The local route requires Admin/Developer/Owner and company ownership; its route body does not itself call the established whole-company financial-report guard. Verify effective upstream authorization and restricted Owner/assigned-location denial before certifying monetary fields. |
| 696ee2143f0b1c | Archived group: group/location/items/qty/value/date; monetary facet/display conditional; actions separate. | UI: all six, restricted amount absence and tenant refusal. Real browser and role combinations. |
| e5573fb6a5abae | Overall comparison: Metric. Side A/B/difference are heterogeneous quantity/rate/money cells. | REP: metric selection. Document mixed-unit restriction, test combined rules/sorting and full report export. |
| 64a02a8ca285d3 | Period comparison: Period and Metric; heterogeneous side cells withheld. | REP: metric/period and incomplete period refusal; grouped row integrity and export tests. |
| fd38a1bf2d0daf | Item comparison: Item, Code, Group. Side A/B/difference change with selected cost/profit/quantity metric; withheld pending typed, authorized metric projection. | REP: complete item count before local page; all three fields, metric switch, role and original export. |
| c215a3a5d101d1 | Adjustment detail: date/voucher/type/direction/location/item/qty/rate/value. | REP: complete response guard, source fields. Exercise all nine with independently authorized stock report fixtures and confirm original report export. |
| 484ffdfeb29b46 | Period report: period/opening/stockIn/stockOut/inHand; stock value/sales/profit withheld. Expand is action. | PURE: all five, daily/monthly. REP for mounted report; test remaining fields and workbook from original scope. |
| f0f4d9d9bd3703 | Grouped sales: date/item/qty; multi-valued location and monetary/profit cells withheld. | PURE: all three. REP for complete snapshot. Verify date semantics, grouped location behavior, role/mobile and original footer/workbook. |
| 882c393f0aa123 | Grouped stock-in: item/qty; grouped date/container/location and rates/value withheld. | PURE: both. REP for complete snapshot. Verify grouped projections, mobile and export. |
| 55d87f7cc4f191 | Purchase: container with supplier fallback, quantity; rate excluded because the source documents no separate cost-role contract. | PURE: both eligible fields and forbidden rate/cost/amount. REP in React. Qualify backend cost-grant response before enabling purchase rate. |
| d6cccb5222b8af | Sale: date/location/quantity/selling rate, not purchase cost. | PURE: all four, literal day and selling price. REP in React. Verify permitted selling-rate role and original export. |
| ee35a93d6a60d2 | Monthly history: month, inward qty/value, outward qty/value, closing qty/value. | PURE: all seven. REP in React. Test all mounted fields, monetary authorization and grand-total/export parity. |
| 7957ae12874d96 | Voucher history: date/particulars/type plus three inward, outward and closing metrics each. POS outward values use selling rate/value, precomputed closing balance retained. | PURE: all 12 and selling vs cost fixtures. REP in React. Verify pinned opening and original chronological balance on every mounted rule; financial grants and export. |
| cc86aa4a015a40 | OTW: item/grade/category/qty/containers/grouped supplier and authorized total cost. Child container rules are per-item. | PURE: authorized/restricted variants, all seven. UI earlier all seven, restricted display/workbook. Still qualify every expanded child field and real viewport, export scope. |
| a694b2f7c533fa | Stock Query directory: Code/Name/Status; Factory location pilot separate. | REP directory and earlier all-field pilot/Chromium. Verify each route mode/role plus directory exact selection. |
| 838d9801a5b401 | Transfers list: historical voucher/date/route/items/total/status/notes, actions separate. | REP list scope and workflow. Verify actual current server field allowlist, all permitted fields, paging/role and original export. |
| 548756b9a61c94 | Immutable revision lines: item/from/was/change/now. Pending editor unfiltered. | UI: all five shared fields, scope reset/pending exclusion. Parent-specific browser and role fixture. |
| 6a6917b31bde12 | Movement detail: incoming type/date/reference/qty/rate/value; outgoing has no reference column, selling values; redacted costs omitted from facets. | UI: six incoming/five outgoing, totals and redaction. Real device/role endpoint parity. |
| 476c181c91b3f9 | Movement monthly: Month plus 12 quantity/rate/value fields. | UI: all 13, grand total and redacted facet restriction. Actual mobile/browser and role endpoint replay. |
| 3f2efc948d6730 | Stock Items server fields name/group/grade/category/aliases/status; grade/category conditional. Selection/action excluded. | REP server contract/role. Exercise each visible field with facet/count/order before page and role-safe export. |
| fd1ca4644d4b56 | Location detail: location/quantity; avg rate/value withheld until dedicated cost contract. | PURE: both eligible fields, negative/zero/blank and forbidden monetary fields. REP React. Confirm backend grant and per-location authorization before enabling monetary facets. |
| 6d88021bd448e7 | Immutable voucher revision: same five revision fields, pending workflow preserved. | UI shared renderer and representative parent. Parent-specific real mobile/role check. |
| 89bed0a13c8e9c | Dynamic stock transfer editing matrix. | Prior approved exclusion; retain full operational selection. |
| 75e98282b42810 | Revision editing/approval preview. | Prior approved exclusion; do not hide approval rows. |

## Next execution commands and authority

Run in a disposable authenticated checkout of the qualification branch, never production:
1. `npm ci --no-audit --no-fund` using the repository-supported Node/npm versions. Run `npm run test:backend -- tests/shared/phase3-projection-contract-matrix.test.ts`; then the shared contract tests and the prior field-acceptance frontend selections.
2. Run `npm run check` (resource-bounded single-threaded if necessary) and `npm run build`, with fresh exit codes. Repeat the Chromium acceptance script and add uncovered surfaces as explicitly traced above. Use isolated synthetic API fixtures and disposable PostgreSQL 18 with the migration/schema check; no real user data.
3. Before any new monetary facet is enabled, verify effective backend grants and assigned-location scope, not merely the hidden menu. Keep the existing safety exclusions and original financial totals/exports. Do not treat visible raw cost data as authorization to expose a picker.
4. Independent full mounted-table/column/permission audit sign-off and LAN site-wide operator company designation remain external acceptance gates. Do not create or infer either. Keep #3815, #3822 and #3831 open pending their respective acceptance criteria.

No CI dispatch, main merge, production deployment, or production write was performed.
