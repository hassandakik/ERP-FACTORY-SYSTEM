# Architecture / God Files / Modularity audit

Repo: `/home/user/ERP-FACTORY-SYSTEM` @ `47b15f7f` (2026-12-08). Read-only audit.
All numbers were produced by scripts in `/tmp/claude-0/s/748928416110/scratchpad/arch/` (TypeScript-compiler-API AST pass over 12,097 files, 18 s: `analyze.mjs`; then `m1..m4.mjs`, `g1/g2.mjs`, `d1.mjs`, `l1.mjs`, `s1.mjs`, `st.mjs`, `t1.mjs`, `dup.mjs`, `fdup.mjs`). "App source" = `client/src`, `server`, `shared` minus tests.

STATUS: final. A1, A3, A4, A5, A7, A8, A9, A10, A12 were confirmed by opening the cited code; the few remaining *unverified* items are marked inline. No project typecheck/lint/build/test was run; nothing in the repo was modified.

## (a) Metrics

| Metric | Value | Source |
|---|---|---|
| App source files / LOC | 8,489 / 1,235,035 (client 3,963 / 581k; server 4,246 / 620k; shared 280 / 34k) | m1.mjs |
| File size p50 / p90 / p99 / max | 137 / 272 / 312 / 752 (max is i18n data; largest logic file 489) | m1.mjs |
| Files > 500 / > 300 lines | 8 (all i18n) / 122 | m1.mjs |
| Files < 30 lines / <= 15 lines | 820 / 346 | m1.mjs |
| Files carrying `// Extracted from ./X` marker | **3,146 (37.1%)**; 965 say literally "to keep that module under the source-size cap" | m4.mjs |
| Extraction families (root + extracted descendants) | 1,226 families covering 4,372 files / 766k LOC (62% of app LOC); 306 families >= 5 files; 18 >= 10 | m4.mjs |
| Sibling-prefix clusters (Foo.tsx + Foo*.ts) | 925; 60 with >= 5 files; 4 >= 10; 2 >= 20 | m2.mjs |
| Dominator subtrees (file + everything reachable only through it) | 917 >= 5 files; 413 >= 10; **187 >= 20; 81 >= 40; 35 >= 80** | d1.mjs |
| Files with exactly one importer | 5,111 (60.2%) | g2.mjs |
| Functions >= 5 lines (app, non-i18n) | 32,828; p50 15, p90 120, p99 255, max 403 | m3.mjs |
| Functions >= 100 / >= 150 / >= 200 / >= 250 / >= 300 lines | 3,963 / 2,488 / 1,308 / 414 / 11 | m3.mjs |
| Functions returning an object literal with >= 30 / >= 60 / >= 100 properties | 289 / 100 / 17 | m3.mjs |
| Functions destructuring >= 20 / >= 30 / >= 40 props from 1st param | 161 / 52 / 16 (max 72) | m3.mjs |
| Hooks with >= 10 / >= 20 / >= 30 `useState` | 109 / 29 / 10 (max 77) | m3.mjs |
| Cyclomatic complexity (own body) >= 20 / >= 30 / >= 50 / >= 80 | 1,194 / 428 / 66 / 12 (max 112) | m3.mjs |
| `ReturnType<typeof useX>` used as a type | 1,141 occurrences in 861 client files | grep |
| `{ done, value }` step sentinel | 277 files (271 server); 164 `if (x.done) return x.value` sites | grep |
| Server helper files taking `res: Response` that register no route | 298 | grep |
| Import edges (app->app) | 41,915 (36,991 runtime-static) | g1.mjs |
| Import cycles (SCCs) | 77 incl. type-only (255 files, largest 12); **2 runtime-static (9 files)**; 3 incl. dynamic import (19 files). 85 mutual-import pairs, all via `import type` | g1.mjs |
| Cross-layer violations client<->server, shared->client/server | **0** | l1.mjs |
| `server/routes` size | 2,119 files / 319,026 LOC = **51% of server LOC** (services 1,505 / 223k; storage 81 / 9.5k) | l1.mjs |
| DB/SQL call sites: routes / services / storage | **5,892 / 3,185 / 239** | l1.mjs |
| Route files that register handlers and contain inline db/sql | 688 of 1,001 (69%); 449 route files open `.transaction(` | l1.mjs |
| services -> routes runtime imports (upward) | 74 edges from 63 service files; edge->routes 23; lib->routes 2 | l1.mjs |
| Client raw `fetch(` vs `apiRequest(` | 672 sites in 404 files vs 718 in 364; `client/src/api/` is 7 files / 248 LOC | l1.mjs |
| `"/api/..."` string literals in client | 4,765 (1,125 distinct paths) | l1.mjs |
| Global `window.fetch` monkey-patches | 14 permanent installers in `client/src/lib` + 4 page-scoped patches | grep |
| Build-time source rewrites (string replace of app source in Vite plugins) | 72 `replaceExactly/Range/AllChecked` calls across 5 plugins in `build/` | grep |
| Flat directories > 100 files | 20 dirs holding 3,741 files (44% of app files); worst 552, 438, 336, 240, 209 | m1.mjs |
| `storage` god object | 263 members assembled by 10 namespace spreads; **13 silent name collisions** (duplicate implementations) | st.mjs |
| Drizzle tables | 528 `pgTable(` in 115 shared files | grep |
| Pure barrels / `export *` files | 87 / 35 | g2.mjs |
| Orphans (zero importers anywhere) | 18 real files (~2.7k LOC) + 53 `.d.mts`; 41 more imported only by tests (~5.0k LOC) | g2.mjs |
| File-level exact duplicates / structural duplicates | 0 / 9 clusters (19 files) | dup.mjs |
| Function-level structural clones (top-level fns >= 15 lines) | 21 clusters, ~2.1k redundant lines | fdup.mjs |
| Test files / LOC vs app LOC | 3,267 / 565,867 (0.46 : 1) | m1.mjs |
| Tests asserting on app source text | 9 (mostly meta-tests of tooling) -- the repo's "0" claim essentially holds | t1.mjs |
| `scripts/*` doing source-text checks on app paths | **70 scripts, ~1,256 substring/regex check sites**; 110 `verify-*.mjs`, 87 of them wired only through `verify:manual` | t1.mjs |
| Coordinator-supplied (repo's own tools) | census: 50,727 edges, 77 cycles (3 runtime), 103 app files > 300 lines, 0 > 500; `report:dead-code`: 1,391 exports used only inside own module; typecheck 44 s; lint 1 error on main | coordinator |

My cycle count (77 total / 3 runtime incl. dynamic) independently matches the repo's own census (77 / 3), which is a good sign that the repo's architecture tooling is honest about what it measures.

## (b) Findings

### A1 -- The god files were sliced, not decomposed: 37% of files are size-cap extractions and the god *modules* are intact
Severity: **high**

Evidence
- 3,146 of 8,489 app files (37.1%) begin with `// Extracted from ./<parent>`; 965 of them state the reason verbatim: "to keep that module under the source-size cap" (m4.mjs).
- The repo documents the mechanics itself: `docs/engineering/code-file-line-policy-phase1.md` ("Top-level split: declarations move verbatim into ... sibling modules", "Route outlining ... `register*PartN(app)`", "Step chaining: large hooks and route handlers are cut into ordered steps; early returns use a `{ done, value }` sentinel"). `docs/engineering/god-file-split-program.md` says the client splits were done by two throwaway tools that "moved roughly 22,000 lines" and discovered props "by asking tsc which names it cannot find".
- Logical module size did not change. Dominator analysis (d1.mjs) -- files reachable only through one entry file:

| Entry (former god file) | Files | LOC | Largest "bag" |
|---|---|---|---|
| `client/src/pages/Settings.tsx` | 181 | 27,466 | -- |
| `client/src/pages/Vouchers.tsx` | 127 | 19,077 | -- |
| `client/src/pages/factory/BaleStockEntry.tsx` | 102 | 15,510 | hook returns 76; component takes 41 props |
| `client/src/pages/factory/FactoryWorkersHub.tsx` | 100 | 15,489 | hook returns 98; 134 `useState` in subtree |
| `client/src/pages/Payroll.tsx` (7 lines) | 82 | 13,416 | `usePayrollState` returns **154** values from **77 `useState`**; `<BulkDialogs>` gets **56 props** |
| `client/src/pages/retail/RetailInventory.tsx` | 77 | 11,635 | -- |
| `client/src/pages/AccountsLegacy.tsx` | 71 | 9,660 | hook returns 104 |
| `client/src/pages/LocationInventory.tsx` | 62 | 8,421 | `LocationInventoryContent` takes **72 props**; model returns 114 |
| `client/src/pages/pos/POS.tsx` | 55 | 8,340 | `usePOSBaseState` returns 109; `usePosCheckout` takes 43 |
| `client/src/pages/properties/PropertyRentalPage.tsx` | 50 | 6,534 | state hook returns 58 |
| `client/src/pages/StockItems.tsx` (7 lines) | 43 | 7,239 | `useStockItems` returns 101; 8 hooks return >= 30 |
| `client/src/pages/factory/FactoryDaybook.tsx` | 38 | 5,206 | filter-state hook returns 68 |
| `client/src/pages/AnalyticsLegacy.tsx` | 37 | 6,090 | `useAnalyticsLegacy` returns 116 |
| `client/src/pages/factory/FactoryLoadingDispatch.tsx` | 35 | 5,848 | section takes 31 props |
| `client/src/pages/factory/FactoryContainerLoadingScan.tsx` | 28 | 5,011 | model returns 91 |
| `client/src/pages/factory/FactoryAdvancesTab.tsx` | 28 | 4,542 | model returns 75 |
| `client/src/components/ChatWidget.tsx` | 28 | 4,982 | `ChatMessageList` takes 59 props; state hook 37 `useState` / returns 90 |
| `client/src/pages/SupplierProfitCheck.tsx` | 27 | 4,330 | model returns 102 |
| `client/src/pages/vouchers/JournalForm.tsx` (8 lines) | 18 | 2,737 | model returns 50 |
| `server/routes/sp/index.ts` | 186 | 30,402 | 721 db call sites |
| `server/routes/factory/bales/index.ts` (was `factoryBalesRoutes.ts`, 3,437) | 81 | 12,669 | 17 `done` sentinel files |
| `server/chatService.ts` (was 1,976) | 79 | 11,628 | 10 numbered `*Cases2/3` files |
| `server/services/inventory/historicalSalesCostRepair.ts` | 43 | 8,239 | `dryRunCompanyStep3` |
| `server/routes/factory/docs-users/index.ts` (was 3,375) | 42 | 5,756 | 11 sentinel files |
| `server/routes/factory/employee-pos/registerNetPositionReportRoute.ts` (was one 1,623-line handler) | 32 | 5,311 | `buildFactoryNetPositionBody` takes 42 fields |
| `server/routes/containers/containerFreightWriteRoutes.ts` (was 1,380) | 16 | 2,534 | `containerFreightWriteRoutesStep` CC 82 |
| `server/routes/factory/raw-stock/rawStockOffloadRoutes.ts` (was 1,496) | 14 | 2,570 | `rawStockOffloadRoutesStep` returns **53 locals** |

  (s1.mjs; 16 of 16 client samples and 5 of 11 server samples contain a >= 30-member bag or step sentinel; verdict per sample in section "Sample verdicts" below.)
- Verified by reading code:
  - `client/src/pages/Payroll.tsx:1-7` is `const model = usePayrollModel(); return <PayrollView model={model} />`. `client/src/pages/payroll/usePayrollModel.tsx:7-290` destructures ~100 names from `usePayrollBaseModel()` and passes ~35 of them straight into `usePayrollBulkActions({...})`, then returns everything again. `PayrollView.tsx:16` types its prop as `ReturnType<typeof usePayrollModel>` and forwards `model.x` one by one (`PayrollView.tsx:27-60`).
  - `server/routes/factory/raw-stock/rawStockOffloadRoutes.ts:26-69`: `const rso1 = await rawStockOffloadRoutesStep({ req, res }); if (rso1.done) return rso1.value; ... rsot1 = await rawStockOffloadRoutesTx({ rso1, offload, tx, req, writeOffloadAuditTx }); ... rsot2 = await rawStockOffloadRoutesTx2({ tx, rso1, offload, rsot1, req })`. The step file's header is "a stage of rawStockOffloadRoutes"; it returns 53 local variables (`rawStockOffloadRoutesStep.ts:~225-275`).
- Repo-wide signature of the pattern: 289 functions return >= 30-property objects (100 return >= 60); 1,141 `ReturnType<typeof useX>` prop types in 861 client files; 350 `model={model}`-style pass-throughs in 145 files; 277 files with the `done` sentinel; 298 non-route server files that take `res: Response`; 60.2% of all files have exactly one importer.
- Prop-drilling at JSX call sites (jsx.json): 113 JSX elements pass >= 20 attributes, 36 pass >= 30, 11 pass >= 40 -- `client/src/pages/LocationInventory.tsx:162 <LocationInventoryContent>` (72), `components/ChatWidgetOpenPanel.tsx:132 <ChatMessageList>` (59), `payroll/PayrollView.tsx:27 <BulkDialogs>` (56), `LocationInventoryContent.tsx:189 <LocationInventoryLocationList>` (54, i.e. the 72 are re-forwarded one level down), `factory-suppliers/FactorySuppliersDialogBundle.tsx:17 <SupplierDialogs>` (54). 35 Props/Params interfaces have >= 30 members (`ChatMessageListProps` 59 incl. 29 callbacks; `PosHandlersParams` 57; `BulkDialogsProps` 56). Deps bags passed hook-to-hook: `pos/POSUsePOSState.ts:85 usePOSActions({...74 fields})`, `pos/usePOSActionHandlers.ts:66` (57), `payroll/usePayrollModel.tsx:115` (43). `usePayrollState.ts` contains 77 `useState` calls (grep-confirmed).
- Read to confirm: `client/src/pages/factory/factorystockallocationv5/components/FactoryStockAllocationV5Dialog4.tsx:10-12` is the "Link Existing Container" dialog, named `Dialog4`, typed `{ model: ReturnType<typeof useFactoryStockAllocationV5Model> }` and pulling 6 fields out of the page-wide model. Eight such `Dialog1..8` files (769 lines) exist for that one page.
- Numbered leftovers that the "no new numbered files" gate grandfathered: `BalesHistoryDialog2..5.tsx`, `FactoryInvoiceDetailDialog2..5.tsx`, `FactoryPendingInvoiceVerifyDialog2..7.tsx`, `FactoryStockAllocationV5Dialog2..8.tsx`, `rawStockOffloadRoutesTx2.ts`, `accrualPass2/3.ts`, `*ReportCases2/3.ts` (36 numbered files; 27 `*Step*.ts`).

Why it matters: the file-size ratchet reports 0 backlog, but coupling, state count and cognitive load are unchanged or worse. To change one Payroll dialog a developer must trace a name through `usePayrollState` -> `usePayrollStateAndForms` -> `usePayrollBaseModel` -> `usePayrollModel` -> `PayrollView` -> `BulkDialogs` (6 files, implicit `ReturnType` contract). Any state change re-renders the whole page because one hook owns all 77 state cells. Step files with `rso1`/`rsot1` bags hide transaction boundaries and early HTTP responses inside "helpers". The metric that CI enforces (lines per file) is now uncorrelated with the property it was a proxy for.

Fix: stop splitting by size; re-compose by responsibility. Per page: (1) co-locate each dialog's state inside the dialog (`useState` moves down; the page keeps only "which dialog is open"), (2) replace `ReturnType<typeof useXModel>` props with explicit narrow prop interfaces, (3) delete pass-through "Model/BaseModel/StateAndForms" layers. Per server step-chain: turn `Step/Tx/Tx2` into named domain functions in `server/services/**` taking typed inputs (no `req/res`), throwing typed errors instead of `{done,value}`. Add a ratchet on what actually matters: max returned-object size (e.g. 25), max props (e.g. 15), max `useState` per hook (e.g. 10), and "non-route file must not accept `res`". Start with the 10 pages above (they are also the highest-traffic screens).
Effort: XL (program-level; ~2-4 days per page cluster, ~60 clusters >= 40 files). Risk: medium-high on money screens -- needs the characterization tests the repo already asks for; low for dialogs whose state is purely local.

### A2 -- God functions survive: 1,308 functions >= 200 lines, clustered just under an invisible ~300 line wall
Severity: **high**

Evidence (m3.mjs; top 20s in appendix)
- 3,963 functions >= 100 lines; 1,308 >= 200; 414 >= 250; only 11 >= 300 (max 403, `client/src/pages/factory/FactoryMasterBales.tsx:37`). The distribution is truncated exactly where a file hits the 300-line warning band: functions were grown/cut to fit files, i.e. file == function for ~1,300 files.
- Highest own cyclomatic complexity: `server/routes/factory/containers/updateInput.ts:17 prepareFactoryContainerUpdate` (112), `server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction.ts:42` (110, inside a `db.transaction` callback), `server/services/intercompany/historicalPeriodicPurchaseEvidence.ts:223` (110), `server/middleware/factoryBackendAccessRequirementPrimary.ts:23` (94), `server/middleware/activityAudit.ts:55` (90), `client/src/lib/parent-routes.ts:4 getParentRoute` (84), `server/routes/containers/containerFreightWriteRoutesStep.ts:15` (82), `client/src/app/authenticatedAppRouteGuard.ts:36` (78).
- 1,194 functions have CC >= 20 against the repo's own review target of 10 (`code-line-policy.reviewTargets.cyclomaticComplexity`); 268 functions nest >= 6 levels against a target of 4 (worst: `server/routes/admin/registerPoSupplierReconciliationApplyRoutes.ts:25`, depth 12).
- Positional-parameter bags: `server/routes/sp/collectFullReconciliationChecks.ts:6` (23 params), `server/helpers/drawInvoicePdfItemRows.ts:22` (21), `server/services/rental/rentalPaymentPostingServicePostScheduledGroup.ts:29` (17), `server/storage/containers-store/offload.ts:14 offloadContainer` (13). 206 functions take >= 6 positional params (target 5).

Guardrail status: `eslint.config.js` has no `max-lines-per-function`, `complexity`, `max-depth` or `max-params` rule (only `max-lines: 30` for `server/routes.ts`); the architecture census gate (`scripts/lib/architecture-metrics.mjs`, `audit-architecture-ratchet.mjs`) blocks per-file *growth* of these metrics versus merge-base but sets no absolute ceiling, so the existing 1,308 long functions are grandfathered indefinitely and a brand-new file may contain one function as long as the 500-line cap allows (*unverified whether the gate treats a new file's functions as growth from zero*).

Why it matters: money-moving code (`offloadContainer`, FX settlement, payroll run update, account migration execute at `server/routes/admin/registerAccountMigrationExecuteRoutes.ts:53`, 316-line handler, depth 6-7) is exactly where the longest/most complex functions live; these are untestable in isolation because they are Express handlers with inline SQL.
Fix: adopt function-level gates on *new* code now (ESLint `max-lines-per-function: 120`, `complexity: 20`, `max-params: 5`, `max-depth: 5` as errors for changed files) and burn down the top 66 (CC >= 50) with characterization tests first. Effort: L for the top 66; XL for all. Risk: medium (financial handlers).

### A3 -- Routes are the business layer: 51% of server code and 63% of all DB access live in `server/routes`
Severity: **high**

Evidence (l1.mjs)
- `server/routes`: 2,119 files / 319,026 LOC; `server/services`: 1,505 / 223,473; `server/storage`: 81 / 9,468.
- DB/SQL call sites (`db|tx.select/insert/update/delete/execute/transaction(` + `` sql` ``): routes 5,892, services 3,185, storage 239. 1,189 route files import `server/db`; 449 open transactions; 688 of the 1,001 files that register handlers contain inline queries.
- Upward dependencies: 63 service files import from `server/routes/**` (74 runtime edges), e.g. `server/services/accounting/journalVoucherPosting.ts:11,12,18` import `../../routes/_helpers`, `../../routes/helpers/voucherAuditTrail`, `../../routes/vouchers/syncJournalToOrderCharge` (confirmed); `server/lib/accountStatementPdfGeneratorHelpers.ts -> server/routes/factory/customers-core/heldUnfinalizedCustomerCharges.ts`; 23 `server/edge -> routes` edges.
- The ESLint "transport-only" rule covers 6 route files (`eslint.config.js:251-271`), i.e. 0.3% of the layer. The repo's own `layering-debt-ratchet` freezes the per-file count of "route files importing server/db" rather than reducing it.

Why it matters: business rules cannot be reused (chat tools, edge sync, schedulers re-implement or reach "up" into routes), cannot be unit-tested without HTTP, and the nominal storage layer is vestigial (4% of queries) so there is no single place to enforce tenant scoping.
Fix: declare the target layering (route = parse/authorize/respond; service = transactions + rules; repository = queries) and move modules domain by domain; first step is mechanical and low risk: relocate the 40-odd `server/routes/**/_helpers.ts`/`helpers/*` files that services import into `server/services/**` so the 74 upward edges disappear, then add an ESLint `no-restricted-imports` rule (services/lib/edge must not import `routes/**`) with zero baseline. Effort: S-M for the upward edges; XL for moving SQL out of 688 route files. Risk: low for relocation, medium for SQL moves.

### A4 -- Production bundle is produced by string-patching application source at build time
Severity: **high**

Evidence
- `vite.config.ts:45-61` registers `heavyListPaginationPlugin`, `salesReportInvalidationPlugin`, `phase1PaginationPlugin`, `lazyHeavyImportsPlugin`, `labelAssetExtractionPlugin`, optionally `salesReportBandwidthPlugin` (env flag).
- `build/vitePaginationPlugin.ts:59-80` rewrites `client/src/main.tsx` and `client/src/pages/Daybook.tsx` with `replaceExactly(source, '<exact source text>', '<new text>')`; `build/viteHeavyListPaginationPlugin.ts:100-126` replaces whole function bodies of the Factory Daybook model. 72 such replace calls across 5 plugins (26 in `viteHeavyListPaginationPluginLegacy.ts`, 23 in `vitePaginationPlugin.ts`, 13 in `viteSalesReportBandwidthPlugin.ts`).
- `build/vitePaginationGuardPlugin.ts:9-30` then wraps the legacy plugin to *skip* rewrites when marker strings show the change "is already integrated" into source, reading the whole extraction family (`build/moduleFamilySource.ts`) because the split scattered the markers.
- Consequence visible in my import graph: `client/src/lib/accountStatementPaginationClient.ts` and `erpDaybookPaginationClient.ts` have zero importers in source -- they are injected into `main.tsx` only by the plugin. The file-line policy doc lists "Pages rewritten by the build-time source transforms" as "deliberately not split ... so the production bundle stays identical".
- Confirmed: the test configs do not load these plugins (`vitest.config.frontend.ts:11` and `vitest.config.ts:35` are `plugins: [react()]` only), so wherever a transform still fires, unit/UI tests exercise different code from the production bundle.
- *Unverified*: which of the 72 replacements still fire on current source vs. are dead no-ops (needs a build; not run by rule).

Why it matters: what developers read, test and review is not what ships. Any refactor of a targeted line either breaks the build ("Missing transform target") or silently disables a production behaviour behind a guard. It also blocks real decomposition of exactly the pages that most need it.
Fix: for each transform, commit the transformed code to source (the guard plugin shows this has already been done for three of them), delete the plugin, and keep only genuinely build-level plugins (bundle budget, CSS color-mix, chunk audit). Effort: M. Risk: medium -- compare built chunks before/after per plugin.

### A5 -- 14 stacked global `window.fetch` monkey-patches implement cross-cutting client behaviour
Severity: **high**

Evidence: `window.fetch = ...` in `client/src/lib/{queryClient.ts:239, requestStormGuard.ts:244, forcedApiRefresh.ts:80, accountingRequestFetchGuard.ts:81, v5AllocationPaginationClient.ts:177, operationalBandwidthFetch.ts:154, bandwidthFetch.ts:202, bandwidthHotspotGuard.ts:199, bandwidthPayloadGuard.ts:100, clientObservability.ts:119, daybookPaginationClient.ts:177, accountStatementPaginationClient.ts:69, containerPaginationClient.ts:18, supplierPurchaseOrderPaginationClient.ts:16}`; installed by bare side-effect imports whose order is the only contract (`client/src/main.tsx:1-7`). Four pages additionally patch and restore fetch while mounted: `pages/Analytics.tsx:53`, `pages/BaleProductsBilingual.tsx:45-88`, `pages/factory/FactoryWorkerDetail.tsx:22-53`, `pages/factory/customerLoadingAvailability.ts:49`. Several interceptors match URL regexes (e.g. `accountStatementPaginationClient.ts:8`) and rewrite requests/responses for specific pages.
Why it matters: pagination, caching, CSRF, bandwidth shaping and observability are invisible at call sites; behaviour depends on import order; a page-scoped patch that unmounts out of order restores a stale `fetch`; every one of the 672 raw `fetch(` and 718 `apiRequest(` calls passes through up to 14 wrappers. This is also *why* legacy pages were never rewritten -- behaviour was bolted on underneath them.
Fix: one `apiClient` with an explicit ordered middleware array (csrf -> storm guard -> cache -> pagination adapters -> observability); pagination adapters become explicit query functions used by the specific pages; delete page-scoped patches. Effort: M-L. Risk: medium (needs request-level regression tests; the repo's `verify-bandwidth*.mjs` only checks source text).

### A6 -- No client API layer: 4,765 hard-coded `/api/...` literals, 672 raw `fetch` calls
Severity: **medium**

Evidence (l1.mjs): 1,125 distinct `/api/` paths typed as string literals across client code; raw `fetch(` in 404 files (554 call sites under `pages/`); `client/src/api/` is 7 files / 248 LOC; `client/src/contracts/` is 2 files / 199 LOC. Server and client share no route/DTO contract (2,604 registered routes per coordinator).
Why it matters: renaming or re-shaping an endpoint requires grep across 400+ files; response types are re-declared per page; nothing detects a client calling a removed route.
Fix: generate a typed route map from the existing `config/route-manifest.json` (it already lists every method+path) and expose `api.get("/api/...")` with literal-type checking; then lint-ban raw `fetch("/api` in `pages/` (the layering-debt ratchet already counts them -- make it reduce). Effort: M for the typed map; L to migrate. Risk: low.

### A7 -- God directories and no coherent placement rule
Severity: **medium**

Evidence (m1.mjs): 20 directories hold > 100 files each, 3,741 files (44% of app files): `client/src/pages/factory` 552, `client/src/pages` 438, `server/routes` 336, `server/services/accounting` 240, `client/src/components` 209, `server/services/factory` 174, `client/src/lib` 155, `server/services/retail` 154, `server/routes/factory` 152, `server/services` 147 (flat, beside 30+ subfolders), `server/edge` 137, `server/routes/sp` 136, `client/src/pages/settings` 133, `server/services/intercompany` 128, `shared` 115.
- Mixed conventions in one tree: `client/src/pages/factory/` contains both flat split families (`FactoryLoadingDispatch*.ts(x)`, 29 siblings / 5,656 LOC) and lower-cased page folders (`factorycontainerloadingscan/`, `factoryadvancestab/`, `factory-suppliers/`, `bale-stock-entry/`, `productiontargets/`) -- three naming styles (concatenated lowercase, kebab, camel).
- `client/src` top level has `pages/`, `factory/`, `properties/`, `erp-core/`, `app/`, `routes/`, `api/`, `contracts/`, `components/`, `hooks/`, `lib/`, `contexts/` -- feature folders and type folders at the same level; page-private hooks live in `client/src/pages/use*.ts` (e.g. `pages/useLocationInventoryModel.ts`, `pages/useStockOTWContentState.ts`) next to 438 unrelated files. Measured: `client/src/factory/` is 3 files / 120 LOC and `client/src/properties/` 13 files / 1,005 LOC while `client/src/pages/factory/` holds 552 direct files -- the feature folders are vestigial stubs, and the rental-payments type cycle (A9) crosses `pages/properties` <-> `properties/`.
- The two biggest flat dirs are mostly fragments: of 438 files directly in `client/src/pages`, 94 are route entry points, 92 are `use*` hooks and **290 are size-cap extraction fragments**; of 552 in `client/src/pages/factory`, 74 are entry points, 126 hooks, **341 fragments**. `server/services/` has 147 loose files (`allocateWholeUnitsByWeight.ts`, `buildCanonicalInvoiceExcelHelpers.ts`, ...) beside its domain subfolders.
- Server root still has 46 files incl. split fragments (`inventoryHelperCreateNegativeLayer.ts`, `aiToolsHelpers.ts`, `netPositionHelperModel.ts`, `runBootHistoricalReconciliation.ts`).
- File names encode extraction, not responsibility: 370 `*Helpers`, 330 `*State`, 178 `*Types`, 156 `*Section`, 120 `*Model`, 72 `*Content`, 58 `*Legacy*`; doubled names such as `AuditLogAuditLog.tsx`, `MixBatchListMixBatchList.tsx`, `netPositionLedgerBalancesLoadNetPositionConfigFx.ts`, `POSUsePOSStateResult.ts`.

Why it matters: a new developer cannot navigate by folder; editor fuzzy-find returns 20-30 files per feature; ownership (CODEOWNERS/`ci-ownership.json`) cannot be expressed by path.
Fix: one rule -- `client/src/features/<domain>/<feature>/{index.tsx, components/, hooks/, api.ts}`; `server/modules/<domain>/{routes, service, repo}`. Move families by `git mv` only (tooling already tracks families via markers). Effort: L. Risk: low (path-only moves) but high churn; do it per domain.

### A8 -- `storage` god object with 13 silent duplicate implementations
Severity: **medium**

Evidence (st.mjs): `server/storage.ts:16-29` builds `storage` from 10 `import * as` spreads -> 263 members, used via `storage.x` at 721 sites in 266 files. 13 names are exported by two modules and silently resolved by spread order: 8 permission functions exist in both `server/storage/auth.ts:134-220` and `server/storage/accounting/permissions.ts:5-90` (byte-similar bodies, verified); `getSystemSetting/setSystemSetting/getParentCompanyId/setParentCompanyId` exist in both `server/storage/system-settings.ts:7` and `server/storage/accounting/system-settings.ts:5` (structural-hash identical, dup.mjs); `deleteCompany` (`auth.ts:88`) is overridden by `company-deletion.ts` and the comment at `storage.ts:26-28` relies on spread order. 36 members are never referenced as `storage.x`; 17 of those are also never imported by name (`updateLedgerAccount`, `createBankAccount`, `updateBankAccount`, `deleteBankAccount`, `createFixedAsset`, `searchStockItems`, `deleteLocation`, ...).
- `.agents/memory/storage-refactor-gaps.md` (functions referenced but missing): **no longer holds** -- every `storage.<name>` referenced in app code resolves to a member (the 7 residual names are `localStorage`-style false positives).
Why it matters: editing the "wrong" copy of a permission function compiles and has no effect -- the same class of bug the repo's own memory note describes for routes. No interface (no `IStorage`) documents the surface.
Fix: delete the shadowed copies in `auth.ts` and `storage/system-settings.ts`; replace spreads with explicit named re-exports (TS then errors on duplicates); delete the 17 unused members. Effort: S. Risk: low.

### A9 -- Type-level cycles and implicit contracts between split siblings
Severity: **medium**

Evidence (g1.mjs): 77 SCCs / 255 files when `import type` edges count; 85 mutual pairs -- all type-only -- typically child-imports-parent-type (`import type { usePayrollModel } from "./usePayrollModel"` in the view, while the model imports the view's siblings). Largest SCCs: offline-prep (12 files across `lib/` + `components/` + `pages/`, 10 of them at runtime via dynamic import), rental payments log (11 files across `pages/properties` and `properties/`), mix-batch export (9), factory workers hooks (8), `server/routes/admin/deleted-items/permanentDelete*` (7).
Runtime-static cycles are only 2 (confirmed: `server/services/accounting/zambiaVoucherRatePolicy.ts:14` imports `storage`): `server/storage.ts -> storage/containers-store/index.ts -> purchase-orders.ts -> services/accounting/zambiaPurchaseCosting.ts -> zambiaVoucherRatePolicy.ts -> storage.ts` (storage <-> services), and `shared/schema/factoryBase.ts <-> factoryBilingualTablesHelpers.ts <-> schema/factory/index.ts` (4 files).
Why it matters: runtime cycles are nearly absent (good), but the type cycles show the split siblings are not independent modules; the storage<->services runtime cycle is an initialization-order hazard in the money path.
Fix: break the storage cycle by passing the system-setting reader into `zambiaVoucherRatePolicy`; move shared types to a `types.ts` leaf per feature. Effort: S (runtime) / M (type). Risk: low.

### A10 -- Source-text coupling moved from tests into 70 scripts
Severity: **medium**

Evidence (t1.mjs): the ratchet says `maxSourceCoupledTests: 0` and my independent scan agrees (9 test files name app paths and assert on text; they are tooling meta-tests). But 70 files in `scripts/` read app source by path and run ~1,256 `includes/test/match` checks -- e.g. `scripts/verify-bandwidth.mjs:9-45` (`requireText(serviceWorker, "if (cached) return cached;", ...)`, 100 checks over 16 source paths), `verify-program2-payments-receipts.mjs` (41), `verify-api-payload-bandwidth.mjs` (39). There are 110 `verify-*.mjs`; 87 are listed in `scripts/run-manual-verification.mjs` (`npm run verify:manual`, which no workflow invokes -- grep of `.github/workflows` finds no reference); 19 distinct ones are called from `pr-checks.yml`. `scripts/lib/readModuleFamily.mjs` and `build/moduleFamilySource.ts` exist solely so these substring checks survive the file splits.
Why it matters: these checks pin literal code, not behaviour; they pass after a refactor that breaks behaviour and fail after one that does not; they are the reason the `// Extracted from` markers must be kept forever (tooling contract).
Fix: convert the ~20 CI-wired ones to behavioural tests (fetch-level tests for bandwidth/pagination), archive the phase/program certification scripts that only attest a past migration. Effort: M. Risk: low.

### A10b -- Tests are coupled to the file layout through 2,562 module mocks
Severity: **medium**

Evidence (ro.mjs): 3,267 test files / 565,867 LOC (0.46 test LOC per app LOC). Tests reference 2,903 distinct app files (34%); 231 of those are size-cap extraction fragments. There are 2,562 `vi.mock("<app module path>")` edges in 722 test files; the repo's own `layering-debt-ratchet` counts and freezes `vi.mock` usage rather than reducing it. 112 test files exceed 500 lines (max 885).
Why it matters: every `vi.mock` path is a hard dependency on where a function lives, so re-composing the fragments (A1) will break hundreds of tests that mock internal seams rather than HTTP/DB boundaries -- the test suite currently *locks in* the mechanical split. Three dead UI families are kept alive only by such tests (A12).
Fix: when re-composing a cluster, first replace its internal mocks with boundary fakes (MSW-style for client, the real test DB the backend suite already uses for server); forbid `vi.mock` of paths inside the same feature folder. Effort: L. Risk: low.

### A11 -- Temporary/phase-named code became permanent
Severity: **low-medium**

Evidence: i18n modules `backendMessagesPhase7Translations.ts`, `propertiesRentalsPhase5Translations.ts`, `reportsExportsPhase6Translations.ts`, `sharedUiPhase3Translations.ts`, `wave8ReleaseTranslations.ts`, `retailWave2Translations.ts`, `mainCatchUpTranslations.ts`; server `services/factory/repairNasraNewCommissions20261125.ts` (101 lines, zero importers), `scripts/audit-historical-factory-suppliers-20261102.ts`; `runPhase1SupplierStatement` / `runPhase3SalesAnalysis` in chat reports; `build/viteHeavyListPaginationPluginLegacy.ts`; 58 `*Legacy*` files of which the docs say "usually means the original implementation, still in use"; one-off customer-specific route families in `server/routes/sp/spGoldenCoast*` (Hadi/Hassan named routes, 3 structurally identical `resolveCompanyPair` copies). Counted by file name (ro.mjs): 57 `*legacy*`, 15 `phaseN`, 4 `waveN`, 11 `V2..V9`, 7 `FreshStart`, 1 dated (`repairNasraNewCommissions20261125.ts`), plus 80 files with `repair` in the name (repair tooling is a permanent product surface here: `pages/BalanceRepair*.tsx`, admin repair routes).
- Same-name facade pairs: 8 of 1,133 exported `register*` names are defined twice in `server/routes` (`registerRawStockBalanceRoutes` in `raw-stock/rawStockBalanceRoutes.ts:10` and `raw-stock/opening-balance/index.ts:13`; `registerLedgerRoutes` in `ledgerRoutes.ts:17` and `ledger/index.ts:15`; `registerCreditNoteRoutes`, `registerFactoryEmployeesPosRoutes`, `registerContainerCostingRoutes`, `registerContainerTrackingRoutes`, `registerImportCycleDiagnosticRoutes`, `registerRawStockRecalcRoutes`). Both halves are live (the outer imports the inner `as registerLegacy...`/`as registerCanonical...`), so nothing is orphaned, but it is the exact "which file with this name is in the chain?" trap that `.agents/memory/route-split-orphans.md` warns about.

Fix: rename by domain, give facade/inner registrars distinct names, move one-off repairs to `scripts/repairs/` with an expiry, delete after run. Effort: S-M. Risk: low.

### A12 -- Orphans and near-duplicates (small, but real)
Severity: **low**

Evidence (g2.mjs + grep verification):
- Zero importers and no reference anywhere outside themselves: `client/src/pages/factory/FactoryNetPosition.tsx` (269), `client/src/pages/factory/productiontargets/ProductionBonusCategoryPreviewPanel.tsx` (266), `ProductionBonusCategoryEvidencePanel.tsx` (188), `client/src/pages/containers/ContainerLoadingState.tsx` (14), `client/src/pages/containerdetail/LinkedDestinationContainerEditor.tsx` (56), `server/routes/factory/employee-pos/netPositionNotInLedger.ts` (94), `server/services/retail/readRetailSacks.ts` (112), `server/services/factory/repairNasraNewCommissions20261125.ts` (101), `client/src/components/CurrencySelector.tsx` (42, superseded by `payroll/SalaryCurrencySelector`), `client/src/components/SpContainerExcelImport.tsx` (219), `client/src/pages/factory/FactoryLoadingDispatchPoExport.tsx` (259, only its helpers are used).
- Referenced only by a verify script (kept alive by tooling): `client/src/components/financial/financial-screen.tsx` (211), `operations/operations-screen.tsx` (230).
- Imported only by tests: 41 files / ~5.0k LOC, e.g. `server/services/accounting/financialCloseService.ts`, `server/routes/stats/statsNetProfitResilience.ts` (255), `server/services/factory/mixBatchCostingIntegrityService.ts` (278), `rawStockCostingIntegrityService.ts` (271), `server/helpers/generateAllCompaniesNetPositionExcel.ts` (282), `client/src/pages/settings/PageVisibilityTree.tsx` (222) -- tested but not shipped.
- Structural clones: `server/routes/stock/groups-items/categories.ts` == `grades.ts` (184 lines), `ManageCategoriesDialog.tsx` == `ManageGradesDialog.tsx` (143), `factoryJsonCargoTrackingService.ts` ~ `jsonCargoTrackingService.ts`, `computeMonthlyPay` duplicated exactly in `factory-payroll/_helpers.ts:41` and `factory-workers/_helpers.ts:92`, `getOrCreateMigrationClearingAccount` duplicated in two admin files, three copies of `classifyLegacy*NetPosition` (55 lines).
- Reachability from the real entry points (ro.mjs): 71 client files / 9,778 LOC are not reachable from `client/src/main.tsx`, and 61 server files / 7,861 LOC are not reachable from `server/index.ts` (the server set includes legitimately script-only `.mjs` tools). Three whole dead client feature families, grep-confirmed to have no importer outside themselves and tests:
  - `client/src/pages/factory/factorystockallocationv5/components/ContainerPlan*` + `containerPlannerEngine.ts` -- 15 files / 2,548 LOC, referenced only by `tests/ui/page-mounts.test.tsx` and `populated-page-mounts.test.tsx`;
  - `client/src/pages/factory/bale-stock-entry/RemoveFromStock*` -- 6 files / 1,087 LOC, no importer at all;
  - `client/src/pages/factory/FactoryNetPosition{,Card,Section}.tsx`, `useFactoryNetPositionState.ts` and 6 `factorynetposition/components/*` -- ~11 files / 1,272 LOC, referenced only by `tests/ui/factory-net-position-performance.test.tsx` (a performance test for a screen that is not routed; the live page is `FactoryNetPositionDetails`, `lazyPages.ts:152`).
  So ~4.9k LOC of dead UI is being maintained, split and tested.
- `.agents/memory/route-split-orphans.md`: **no longer holds**. Every file under `server/routes` that registers handlers is reachable from `server/index.ts` except `server/routes/stats/statsNetProfitResilience.ts` (1 handler, test-only); no unreachable `index.ts` mirrors remain. Shadowed duplicate registrations are ratcheted at `MAX_SHADOWED_REGISTRATIONS = 67` (`tests/route-manifest.test.ts`), down from 142 in the docs.
Fix: delete the three dead families and the 13 single dead files (~6.8k LOC) together with the tests that only mount them; decide ship-or-delete for the remaining test-only files; parametrize the category/grade pair; add a CI check "every app file is reachable from an entry point or allow-listed". Effort: S. Risk: low.

## Priority order
1. A8 (S), A12 (S), A9 runtime cycle (S), A3 upward-import relocation (S-M) -- cheap, low-risk, immediately reduce confusion.
2. A4 then A5 (M each) -- remove build-time patching and the fetch-patch stack; both currently block honest refactoring and testing.
3. A2 gates on new code (S) + new ratchets on bag size/props/useState (S) -- stop the bleeding with metrics that track cohesion rather than line count.
4. A1 re-composition, page by page, starting with Payroll, LocationInventory, POS, StockItems, ChatWidget, rawStockOffload, containerFreightWrite (XL overall).
5. A7 directory restructuring per domain alongside step 4; A6 typed API map; A10/A10b test and script decoupling as each cluster is touched.

## Sample verdicts on former god files (27 clusters)
Legend: MECH = mechanical slice (bags/steps, no real interface); PART = partially cohesive; GOOD = real modules.

| Cluster | Verdict | Why |
|---|---|---|
| Payroll (82 files) | MECH | 154-value state hook, 56-prop dialog host, 4 pass-through model layers |
| LocationInventory (62) | MECH | 72-prop content, 114-value model, `...DialogsHost` copies of 39 props |
| POS (55) | MECH | 109/107/106-value state objects (`usePOSBaseState`, `usePOSSaleState`, `buildPOSStateResult`) |
| AccountsLegacy (71) | MECH | 104-value model |
| StockItems (43) | MECH | 8 hooks each returning >= 30; root is 7 lines |
| AnalyticsLegacy (37) | MECH | 116-value hook |
| FactoryWorkersHub (100) | MECH | 14 bag hooks, 134 useState |
| BaleStockEntry (102) | MECH/PART | tab sub-features are separable but share 76-value state |
| ChatWidget (28) | MECH | 59-prop list, 37 useState in one hook |
| SupplierProfitCheck (27) | MECH | 102-value model |
| FactoryContainerLoadingScan (28) | MECH | 91-value model |
| FactoryAdvancesTab (28) | MECH | 75-value model |
| FactoryLoadingDispatch (35) | MECH | 29 flat siblings, 31-prop section |
| JournalForm (18) | MECH | 50-value model behind 8-line root |
| PropertyRentalPage (50) | PART | components have <= 13 props; but root fn still 296 lines / CC 47 and 58-value state |
| FactoryDaybook (38) | PART | done by hand (types/utils/entry-views): max 11-13 props; filter-state bag of 68 remains |
| rawStockOffloadRoutes (14) | MECH | `Step`/`Tx`/`Tx2`, 53-local bag, `req/res` threaded |
| containerFreightWriteRoutes (16) | MECH | `...RoutesStep` CC 82 |
| statsNetProfitRoutes (10) | MECH | `...RoutesStep`, sentinel |
| supplierStatementRoutes (4) | PART | named loaders but 23-field bag + sentinels |
| employeeNetPosition (32) | PART | named pipeline phases (inventory/ledger/supplier/totals/body) -- readable; contracts are `Awaited<ReturnType<...>>`, lives in routes, 42-field body input |
| factory/bales (81) | PART | one-route-per-file registrars are clean; 17 sentinel step files |
| factory/docs-users (42) | PART | same |
| chatService (79) | PART | domain folders under `server/chat/`; numbered `*Cases2/3` |
| historicalSalesCostRepair (43) | MECH | 35 flat prefixed siblings, `dryRunCompanyStep3` |
| git routes (22) | GOOD | hand split by responsibility (reports/import/whatsapp/agents) |
| storage (53) | PART | domain modules, but spread god-object + duplicates (A8) |

Score: 16 MECH, 9 PART, 1-2 GOOD.

## Appendix -- top lists (file:line), from `arch/m3.out`
Longest functions: FactoryMasterBales.tsx:37 (403); suppliers/SupplierDetailDialogTabsSection.tsx:30 (335); poimport/PropertiesIntercompanyPOImport.tsx:13 (332); server/routes/retailCatalogRoutes.ts:26 (332); server/routes/admin/registerAccountMigrationExecuteRoutes.ts:53 (316, single handler); factory/useEditProformaV5DrawerState.ts:17 (315); components/OffloadDialogModel.ts:10 (311); pages/useStockOTWContentState.ts:28 (303); server/services/accounting/accountMigration/statementHandoverExecute.ts:52 (302); poimport/usePropertiesIntercompanyPOImportState.ts:27 (301); server/routes/factory/customer-orders/registerOrderRepricingRoutes.ts:31 (298); properties/PropertyRentalPage.tsx:22 (296); AccountMigration.tsx:22 (295); components/InvoiceSummaryBar.tsx:5 (293); LocationInventoryLocationList.tsx:18 (293); factorypendinginvoiceverify/useFactoryPendingInvoiceVerifyMutations.ts:7 (293); accounts/AccountStatementView.tsx:20 (292); server/routes/erp-payroll/registerPayrollRunUpdateRoutes.ts:34 (292); server/routes/sp/spMigrationRehearsalContainers.ts:19 (291); pages/useLocationVouchersState.ts:20 (290).

Most props (destructured): LocationInventoryContent.tsx:14 (72); chat-widget/ChatMessageList.tsx:17 (59); payroll/BulkDialogs.tsx:13 (56); LocationInventoryLocationList.tsx:18 (54); factory-suppliers/SupplierDialogs.tsx:17 (53); vouchers/PaymentReceiptTab.tsx:13 (48); factory/WipersReEntryCreatePanel.tsx:19 (46); factory/useFactoryLocationInventoryActions.ts:12 (46); payroll/usePayrollBulkActions.ts:9 (43); pos/hooks/usePosCheckout.ts:10 (43); payroll/usePayrollEmployeeEditing.tsx:14 (42); server/routes/factory/employee-pos/netPositionResponseBody.ts:4 (42); factory/FactoryInvoiceCreateSection.tsx:16 (41); bale-stock-entry/StockEntryTabSection.tsx:12 (41); factory-suppliers/SupplierStatement.tsx:76 (41); pos/pos-components/PosMobileLayout.tsx:65 (41); LocationInventoryLocationDialogs.tsx:14 (39); LocationInventoryLocationDialogsHost.tsx:12 (39); git-containers/FilterBar.tsx:10 (39); location-inventory/LocationDialogsView.tsx:30 (39).

Largest returned bags: payroll/usePayrollState.ts:6 (154); factoryworkerdetail/useFactoryWorkerDetailModelResult.ts:6 (136); factory-suppliers/useFactorySuppliersModel.tsx:5 (118); analyticslegacy/useAnalyticsLegacy.tsx:13 (116); pages/useLocationInventoryModel.ts:6 (114); factoryworkerdetail/useFactoryWorkerDetailState.ts:11 (112); factory/useFactoryLocationInventoryViewState.ts:43 (110); payroll/usePayrollStateAndForms.ts:40 (110); pos/usePOSBaseState.ts:14 (109); pages/useLocationInventoryData.ts:13 (108); pos/usePOSSaleSetup.ts:5 (107); pos/usePOSSaleState.ts:9 (107); pos/POSUsePOSStateResult.ts:5 (106); accountslegacy/useAccountsLegacyModel.ts:51 (104); supplierprofitcheck/useSupplierProfitCheckModel.tsx:13 (102); factoryproformas/useFactoryProformasModel.ts:6 (101); stockitems/useStockItems.ts:5 (101); pages/DaybookModel.ts:16 (100); factoryworkers/useFactoryWorkersModel.tsx:59 (98); factorypayrolltab/useFactoryPayroll.tsx:11 (96).

Most useState: payroll/usePayrollState.ts:6 (77); settings/datatoolstab/useDataToolsImportState.ts:32 (38); components/useChatWidgetState.ts:24 (37); production-raw-stock/useOffloadFormFields.ts:7 (34); factory-suppliers/useFactorySuppliersUiState.ts:26 (32); factoryproformas/useFactoryProformasUiState.ts:16 (32); factorycontainerloadingscan/useFactoryContainerLoadingScanUiState.ts:19 (30); pos/hooks/usePosState.ts:6 (30); stock-transfer-order/useStockTransferOrderFormState.ts:18 (30); supplierprofitcheck/useSupplierProfitCheckInputs.ts:67 (30) ... (20 listed in m3.out). useEffect is well controlled: max 6 per hook.

Highest CC / deepest nesting / most positional params: see A2 and `arch/m3.out`.

Fan-in hubs: server/db.ts 2,285; shared/schema.ts 1,806; ui/button.tsx 1,289; server/lib/httpHandlers.ts 1,029; server/auth.ts 967; server/lib/money.ts 928; server/lib/logger.ts 885; server/lib/validateRequest.ts 809; client/src/lib/queryClient.ts 577; CompanyContext.tsx 347; server/storage.ts 252.
Fan-out hubs: client/src/lazyPages.ts 185; server/routes/applicationRoutes.ts 99; server/routes/factoryRoutes.ts 59; server/edge/eventStreamOperatorApply.ts 54; client/src/lib/downloadOfflinePrepDatasets.ts 48.

## (c) What is genuinely good
- Zero client<->server imports, zero shared->client/server imports; 2 runtime-static cycles in 8.5k files (g1.mjs, l1.mjs). That is unusually clean.
- Almost no `any`: 3 `: any` in client, 15 in server, 3 `as any` total.
- File-level duplication is nil (0 exact; 9 structural clusters); function-level clones ~2k lines in 1.2M.
- Composition roots are genuinely thin and guarded (`server/routes.ts` <= 30 lines, `applicationRoutes.ts` 213, `App.tsx` 171, `AuthenticatedApp.tsx` 150) with forbid-pattern ratchets.
- The route manifest + smoke sweep + characterization pins made the route splits *safe* (the docs are candid that safety != design). Server "one registrar per file" splits (`register<X>Route.ts`) are a real improvement in findability.
- The repo measures itself honestly: its own census reports the same 77/3 cycles I measured; the docs openly say Phase 4 remainder "is design work" and that `AdvancesView` "relocated a god file rather than splitting one". Review targets (function 50/75 lines, CC 10, nesting 4, params 5) already exist in `code-line-policy` -- they are just advisory.
- Orphan rate is low (18 dead files of 8.5k); the earlier storage-gap problem is fixed.
- `useEffect` usage is restrained (max 6 per hook) and server state goes through TanStack Query (738 files).

## (d) Score: 43 / 100

| Rubric | Weight | Score | Note |
|---|---|---|---|
| Dependency hygiene (cycles, cross-layer, dup) | 20 | 16 | near-clean graph; minus services->routes and storage<->services |
| Real modularity (cohesion, interfaces, bag sizes) | 25 | 6 | 37% size-cap extractions; 289 >= 30-value bags; page modules of 50-180 files with one shared state |
| Function-level health | 15 | 5 | 1,308 fns >= 200 lines, 1,194 with CC >= 20 |
| Layering (routes/services/storage, client API) | 15 | 4 | 63% of SQL in routes; no API layer; fetch monkey-patch stack; build-time source patching |
| Discoverability / directory structure / naming | 10 | 3 | 20 dirs > 100 files, three naming schemes, extraction-artifact names |
| Dead code / leftovers | 5 | 4 | small |
| Tooling & safety net for refactoring | 10 | 5 | strong ratchets, route manifest, honest census; but the gates optimise a proxy (lines/file), 70 scripts pin source text, 2,562 module mocks pin layout, tests do not run the build transforms |

Total 43 (16+6+5+4+3+4+5). The surface metric (0 files > 500 lines) is true and irrelevant: the god modules are all still there, now spread over 3-4x as many files with implicit interfaces.
