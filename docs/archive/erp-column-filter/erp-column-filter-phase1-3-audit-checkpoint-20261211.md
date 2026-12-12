# Phase 1–3 audit and verification checkpoint — 2026-12-11

Candidate: `361ce80d4ae235bf154cfc670b8eabd07a8a9cca` on `feature/filter-phase1-3-integration-20261211`.
Integration base: `2ea98f8d0104cda05b3f7aa9d93f3ecf3db713fa`.
This is a source-level and isolated-test checkpoint, **not production or full integration certification**. Main was not changed; Phase 4 remains separate.

## Phase 1 — reconciliation of the 44 historical upstream-open checks

Revision 4 inventory: 701 IDs previously reconciled between CSV and JSON. The 44 historical WINDOW_TRACED_UPSTREAM_OPEN IDs are each accounted for below. Counts describe this checkpoint, not a replacement certified audit status: 21 SOURCE (correction or source evidence recorded; runtime/coverage not certified), 17 OPEN (specific unresolved source scope or policy question), 6 EXCLUDED (previously approved). No new exclusion is approved here.

| Audit IDs | Checkpoint | Evidence / remaining question |
|---|---|---|
| `a206d1e8fa7e95` | SOURCE | Chatbot Settings directory scope correction carried from verification-corrections; restricted user runtime test outstanding. |
| `998e4e18eedc6b` | OPEN | Convergence: active-company Admin/Owner transaction and tenant assertions traced; deeper stock evidence loader completeness remains to establish. |
| `625653cd3a5c82` | SOURCE | Country activity: loadCountryActivityCompanies.ts:31–44 and statsCountryActivityRoutes.ts:23–95 restrict aggregates to authorized company IDs. |
| `5eaf6f0df98758`, `a76c7611d600d0`, `81f9d7508ff3ee` | OPEN | Import Cycle Diagnostics: privileged company snapshot and diagnostic projections traced; exact projection limits and complete-data claims still require adjudication. |
| `6acb57bea3540a` | OPEN | Intercompany links: registerIntercompanyLinkListCreateRoutes.ts:37–72 uses Admin/Developer authorization; policy for accessible-company scope must be confirmed before declaring complete. |
| `2532de2433936c`, `c65b2b607ae7d4` | SOURCE | Sales comparison/grouped sales: salesReportBandwidthRoutes.ts:174–242 guards report and authorized company set; runtime/grouped parity pending. |
| `4bfba32881e6d6` | SOURCE | Agent ledger: opening metadata and transactions in one complete snapshot; integrated fixture correction 098798c. |
| `3e783be6dafea4`, `07a06b64b368aa` | SOURCE | Sales by sale/items: corrected authorization path; filterReportReadAccess.ts:57–72 checks target company permissions and location constraints. |
| `787fc06a67ff80` | SOURCE | Net profit: readNetProfitStatement.ts and reportsNetProfitStatementRoutes.ts reuse statement calculation; financial parity pending. |
| `49f8504857f5ec` | SOURCE | Unified dashboard: bounded top-N sample explicitly labeled, not a complete dataset. |
| `f2aa44e33a9922` | OPEN | Factory edge status: FactoryEdgeOperatorPanel.tsx:36,124 consumes status.streams; server access and complete stream scope still need evidence. |
| `880838864732f5` | SOURCE | Mix batch: correction branch redacts restricted cost data and prevents restricted editing. |
| `14f65681f9e706` | OPEN | Barcode article: baleLookupArticleRoutes.ts:19–134 company scoped, near-match limit 50; storage helper coverage remains open. |
| `b10bc9392344b6` | OPEN | Broker visual: loadBrokerVisualStatement.ts:15–106 traced company/broker/date path; repeated dynamic where calls and total scope require investigation before certification. |
| `cc4f8dc55bf03b` | SOURCE | Factory invoice/document price comparison: authorized profile and cost permission correction integrated. |
| `a1ac1b13f34723` | SOURCE | Finalized returns: complete grouped snapshot and matching search/export path integrated. |
| `40de99f11e9a44` | OPEN | Factory invoice list: useFactoryInvoicesData.ts:145–155 and registerOrderListAndCustomerChangeRoutes.ts:105 onward; summary limit versus complete caller scope not resolved. |
| `5148a8340ab829` | SOURCE | Pressing: server-paged complete-result facets and export correction carried; actual large-data verification pending. |
| `5e1847f2414c2a` | OPEN | Linked raw batch: productionValueReportStep.ts:63–170 and production-value-report.ts:99; linked-batch semantics and limits remain to establish. |
| `c101ae858701bb`, `194d1d7993cef6` | OPEN | Loading comparison/loaded bales: useFactoryContainerLoadingScanData.ts:107–146 and ProformaProgressPanel.tsx:159–161; workflow eligibility and source scope unresolved. |
| `396ef19760401f`, `e71a7dd6b0df26` | OPEN | Supplier mix summary/daily: productionValueReportStep.ts:63–170 and SupplierMixSection.tsx:98,234; deeper derivation and completeness unresolved. |
| `37990dff543f2c` | SOURCE | Bonus rate history: separate complete searchable path; current settings unchanged. |
| `cf2b72c25c03e6`, `e4de50ace9f0df` | OPEN | Payroll active/history: useAdvancesTabData.ts:55–71 company-keyed requests; exact downstream scope and limits require evidence. |
| `4811542f479224` | SOURCE | Worker deductions: checked complete-page loading correction integrated; capacity testing outstanding. |
| `45d46b688c52a5` | OPEN | Negative stock: NegativeStockDialog.tsx:60 filters supplied records; parent/backend scope remains to establish. |
| `692a4e45bfe1c0` | SOURCE | Retail stock-count: registerRetailStockCountSessionRoutes.ts and retailStockCountQueries.ts:192–195 restrict pages/facets by allowed location. |
| `882c393f0aa123` | SOURCE | Stock Flow stock-in: registerStockInSalesSummaryRoutes.ts:191–252 and readStockFlowHistory.ts validate complete snapshots and refuse excess capacity; bounded to 250,000 rows / 64 MiB. |
| `7957ae12874d96` | SOURCE | Stock item vouchers: stockSummaryRoutes.ts:20–29 requires ERP financial stock access, loadStockItemMonthOpening.ts:23–33 validates company ownership; cache scope/error guards integrated. |
| `548756b9a61c94` | SOURCE | Stock transfer revisions: immutableStockTransferRevisionRoutes.ts:43–56,162–184 enforces company and assigned-location revision eligibility; immutableStockTransferRevisionQueries.ts:54–101 loads nested items. |
| `6a6917b31bde12`, `476c181c91b3f9` | SOURCE | Stock movement detail/summary: posInventoryHistoryGuards and posInventoryCostBoundary.ts preserve company/location/item and financial-field checks. 361ce80 removes monetary facets for costVisible:false and hides stale results. |
| `89bed0a13c8e9c`, `75e98282b42810`, `3d858758acd0d8`, `92f1fc2f5adc64`, `699c01a8790618`, `45db1772f57d4f` | EXCLUDED | Previously approved workflow exclusions: transfer selection matrix, revision editor, attendance editor, pressing target editor, payout preview, weekly payment selection. Do not convert operational selection/editing to report filters. |

The integrated verification-corrections record is [erp-column-filter-verification-corrections-20261211.md](erp-column-filter-verification-corrections-20261211.md). SOURCE includes carried corrections whose runtime results have not been established. OPEN rows must remain unresolved, not silently reclassified. Reconcile the full inventory against actual mounted routes, permissions and dataset contracts before replacing the revision 4 baseline.

## Phase 2 — shared filtering verification

The exact candidate's six shared modules were compiled with strict TypeScript in isolation. Git blob identities were checked against the integrated candidate. 37/37 isolated Node assertion groups passed for strict/legacy comparisons, numeric/date inputs, literal punctuation, blank/zero/leading-zero values, include/exclude, prototype field handling, multi-rule logic, ordering, facet search/paging and selection retention, Retail Catalog and Sales History scalar contracts, and Daybook SQL generation. Daybook SQL was transpiled with its shared alias mapped to the exact local module; no actual SQL execution. Real Drizzle regression test `tests/retail-sales-history-integrated-header-query.test.ts` is present but has not been executed. No application typecheck or React/browser certification is implied.

## Phase 3 — source inventory and validation

Revision 4 has 28 Phase 3 IDs: 26 eligible surfaces have source-level filter wiring observed; two are approved workflow exclusions. This does not prove every visible column, route variant, cost permission, mobile layout, or export behaves correctly. Source locations refer to the integrated candidate and may shift with later edits.

| Audit IDs | Source evidence |
|---|---|
| `6c9f4ef174b011`, `a18dcf3b90c36b` | Pending/used barcodes: barcode-manager/BarcodeManager.tsx:107,234. |
| `eab059b103a0d4` | Combined items: stockotw/CombinedInventoryItemsTable.tsx:191–199. |
| `9e574dae8ccfe0` | Inventory repair applied results: inventory-repair/InventoryRepairSummaryCard.tsx:106–120,187–190. Preview workflow not filtered. |
| `c14f94fc2cd9f1` | Opening stock debug: opening-stock-detail/OpeningStockDetailDialogContent.tsx:29,68–83. |
| `696ee2143f0b1c` | Archived stock groups: orphaned-records/OrphanedArchivedStockGroupsSection.tsx:25–59. |
| `e5573fb6a5abae`, `64a02a8ca285d3`, `fd38a1bf2d0daf` | Comparison overall, periods and items: stock-in-sales-report/StockInSalesReportComparisonSection.tsx:47–80,91,126,189. |
| `c215a3a5d101d1`, `484ffdfeb29b46`, `f0f4d9d9bd3703`, `882c393f0aa123` | Stock Flow adjustments/period/sales/stock-in tables: integrated complete-data guards and report controls. |
| `55d87f7cc4f191`, `d6cccb5222b8af` | Purchases/sales: StockItemDetailMovementCards.tsx:45–46,57–70,115–129. |
| `ee35a93d6a60d2` | Monthly history: stock-item-history/StockItemHistoryCardContent.tsx:41,44,76,137. |
| `7957ae12874d96` | Stock item vouchers: StockItemVouchers; opening balances and original running-balance chronology retained. |
| `cc86aa4a015a40` | Grouped OTW: stockotw/StockOTWContentContent.tsx:46–52. |
| `a694b2f7c533fa` | Stock Query directory: StockQuery.tsx:162,175–177,224–247; ERP/Properties branch, factory route separately tracked. |
| `838d9801a5b401` | Transfers: StockTransfers.tsx:129–141 toolbar, useStockTransfersState.tsx:129–140 filtered rows. |
| `548756b9a61c94`, `6a6917b31bde12`, `476c181c91b3f9` | Read-only revision history and movement detail/summary: complete authorized source paths above; cost visibility guard 361ce80. |
| `89bed0a13c8e9c`, `75e98282b42810` | Approved transfer selection/revision-editor exclusions. |
| `3f2efc948d6730` | Stock items: stockitems/StockItemsViewErpListTableSection.tsx:83–92. |
| `fd1ca4644d4b56` | Inventory location detail: useStockItemDetailState.tsx:212–236. |
| `6d88021bd448e7` | Voucher revision history: vouchers/StockTransferRevisionHistory.tsx:134 (read-only). |

32/32 isolated assertion groups for inventory complete-page loading and Stock Flow guards passed on exact source blobs `4dbdf02659b3532e4bba9892670601bfa751a392` and `aab244154de53707887410133d911be472d83cd2`.

Follow-up `361ce80d4ae235bf154cfc670b8eabd07a8a9cca`: stock history monetary filter fields are removed when the server reports `costVisible: false`; history query data is hidden during fetching or on failure, with company-aware enablement and cancellation. The exact helper blob `4ffb8b03802e74c997866ca6ab180897b2c70d5b` compiled strictly and passed 4/4 isolated assertion groups. Added `tests/unit/stock-history-filter-scope.test.ts`; repository Vitest not run.

**73/73 isolated assertion groups passed in this checkpoint** (32 + 37 + 4). This is not a count of verified UI screens or full-suite tests.

## Closure gates still required

- Resolve the 17 unresolved source questions, reconcile inventory against mounted routes, and confirm report versus workflow eligibility.
- Full repository TypeScript check, build, Vitest suite, real database fixtures/SQL and authorization tests; verify latest main has not diverged from the pinned integration base.
- Authorized and restricted tenant/role runtime checks, desktop/mobile UI, facets, sort/search/reset, pagination/completeness, cost visibility, financial totals and export parity on the eligible surfaces. Validate complete-report capacity refusal and stale response handling.
- No main merge, deployment, production data writes or CI invocation during this checkpoint.

Environment limitation: full Git checkout failed at DNS resolution; project dependencies, PostgreSQL and authenticated browser/test environment unavailable. The integration branch is a review/test candidate. Do not mark issues #3815, #3822 or #3831 complete on isolated evidence alone.
