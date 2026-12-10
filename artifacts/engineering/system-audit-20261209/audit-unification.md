# Audit — Unification of business logic, backend and shared code

Repo: `/home/user/ERP-FACTORY-SYSTEM` at `47b15f7f`. Read-only audit. No typecheck, lint, build or test was run; no code was executed, so every statement about behaviour comes from reading source.
Analysis scripts and raw output: `/tmp/claude-0/s/748928416110/scratchpad/unify/` (`clones.mjs`, `names.mjs`, `routes.mjs`, `tables.mjs`, `dupcols.mjs`, `*.json`, `*.txt`).

Size measured: server 4,205 files / 617,946 lines; shared 288 / 34,927; client/src 4,118 / 596,724. 528 `pgTable` definitions in `shared/schema`. 2,604 routes in `config/route-manifest.json`.

Counts are greps over non-test `.ts`/`.tsx` files unless stated. Function-name counts cover top-level declarations only.

## Score: 52 / 100

| Area | Weight | Score | Why |
|---|---:|---:|---|
| Ledger posting and DB guards | 20 | 16 | One engine with real DB triggers behind it; about 60 direct entry writers remain |
| Inventory and costing | 15 | 6 | Four stock subsystems; the ERP helper is bypassed; Factory stock has no helper at all |
| Master data and schema | 15 | 6 | Customers are shared; suppliers, workers, products, containers and FX rates are forked; 15 tables have two or three Drizzle definitions |
| Reports and balances | 10 | 4 | A single balance engine exists, but 98 files aggregate the ledger themselves and net position has three rule sets |
| Access control | 10 | 5 | One manifest covers every route; seven permission stores and 275 inline role checks sit behind it |
| Shared utilities (money, dates, export, PDF) | 10 | 5 | Server money is disciplined; the client is float-based; four Excel and five PDF mechanisms |
| Shared contracts (types, validation, API shape) | 10 | 4 | The client re-declares models; request schemas are server-only; success envelopes are mixed |
| Company-specific hardcoding | 5 | 2 | 99 Golden Coast files and 29 literal company-ID comparisons |
| Honesty of certification | 5 | 4 | The scripts and trackers say plainly that they are source checks; "certified" is not supported |

## (a) Concept × module matrix

"Engine" means one implementation that every module calls. "Fork" means separate code or tables per module.

| Concept | ERP | Factory | Properties / rental | Retail | SP / Golden Coast | Intercompany | Implementations | Shared engine? |
|---|---|---|---|---|---|---|---:|---|
| Voucher creation | `postErpVoucherTx` (76 calls) | `postFactoryVoucherTx` (62) | `postErpVoucherTx` (16) | `postBalancedVoucherTx` (10) | engine (15) + factory wrapper (11) | `postErpVoucherTx` (21) | 1 engine, 2 wrappers | Yes — `centralPostingEngine.postBalancedVoucherTx` |
| Voucher entry edits and resync | 52 drizzle + 11 raw direct inserts in 42 files (containers 15, credit notes 9, account migration 4) | 3 | 0 | 0 | 7 + 11 raw (migration) | 0 | many | No — only DB triggers are common |
| Side ledgers | `customer_balances` (16 writers) | `factory_daybook_entries` (81 writer calls + 10 direct inserts), `customer_balances` | `property_monthly_ledger`, `property_payments` (15 write sites) | `retail_cash_movements` | `sp_stock_movements` | allocation tables | 5 | No |
| Stock quantity and value | `inventory` through `adjustInventory` (33 calls; 32 bypass writes) | `factory_bales` (90 write sites / 73 files), `factory_raw_stock` (36 / 30), `factory_mix_batches` (32 / 26) | — | `retail_variant_inventory` (6 / 5), `retail_stock_movements` (5 / 5) | `sp_stock_movements` (11 / 11) | uses ERP | 4 subsystems | No |
| Costing | Weighted average, 7 dp rate | Supplier locked rate and moving average per kg at 6 dp; historical replay V7 | — | Sack cost allocation | FIFO lots | — | 4 | No |
| Customers | `customers` + `customerService` | same table, same service | — | same service | — | — | 1 | Yes |
| Suppliers | `suppliers` (two Drizzle definitions) | `factory_suppliers` | `properties_supplier_aliases` | ERP | ERP | provisions ERP suppliers | 2 masters + alias table | No |
| Workers and payroll | `employees`, `erp_payroll_runs`, `employee_advances` | `factory_workers`, `factory_payrolls`, `factory_worker_advances` | — | — | — | — | 2 | No |
| Products | `stock_items`, `bale_products` | `factory_bale_products` (three Drizzle definitions) | placeholders merged by migration 0054 | `retail_products`, `retail_product_variants` | ERP stock items | alias mapping | 3 masters + 3 mapping tables | No |
| Containers and POs | `containers` (61 write sites), `purchase_orders` (25) | `factory_containers` (58), plans, shipping rows | cutover history tables | — | `sp_containers` (16) | import batches | 3 | No (tracking provider chain partly shared) |
| Sales | voucher + `sales_items` (17 write sites) | `factory_pos_sales`, customer orders, proformas | — | `retail_pos_sales` | `sp_sales`, Golden Coast POS | — | 5 | No (all post through the ledger engine) |
| FX rates | `exchange_rates`, CFA per USD (divide) | `factory_fx_rates`, USD per unit (multiply) | ERP | ERP | ERP + Zambia policy files | ERP | 2 stores, opposite conventions | Partly — `currencyAmounts.ts` and `normFactoryEntry` |
| Document numbering | `allocateVoucherNumberTx` | same + family prefixes | same | barcode sequences | SP-* prefixes | same | 1 engine, 7 sequence tables, 6 `Date.now()` numbers | Mostly |
| Period lock | DB triggers on `vouchers` and `voucher_entries` | same | same | same | same | same | 1 (DB) + 3 closure tables | Yes |
| Frozen history | app check `voucherMutationBlockReason` | dispatch voucher triggers | `properties_cutover_voucher_history` trigger | sack voucher lock (app) | `SP_MIGRATION_READONLY` and Golden Coast programme lock (app) | `intercompany_legacy_*` triggers | 1 app classifier + 4 trigger families | Partly |
| Access control | manifest + `erp_user_page_access` | manifest + `factory_user_page_access` + boundary middleware | rental permission middleware | POS capability scope | `sp_permission_grants` | `intercompany_permission_grants` | 1 manifest, 7 stores, V2 in shadow | Partly |
| Audit log | `logAudit` (172), `writeAuditEvent` (122), 47 direct inserts, DB row triggers | + `factory_duty_audit_log` | — | — | `sp_audit_events` | `intercompany_audit_events` | 3 helpers, 7 tables | Partly |
| Net position | `netPositionHelper` + live, historical and Excel classifiers | 34 Factory files | standard path | stock adapter | Golden Coast projection | group net position | 5+ | No |
| Excel export | universal-excel, `excelHelper`, raw exceljs, SheetJS | same four | raw blob downloads | CSV + Excel | SP form V1 and V2 | — | 4 | Partly (63 of 215 files) |
| PDF and print | pdfkit, puppeteer | pdfkit | — | — | — | — | 5 libraries + `window.print()` | No |
| WhatsApp and email | `whatsappService` (green-api), resend | same service, separate rules table | — | — | — | — | 1 | Yes |

## (b) Duplication metrics

Clone detector (`unify/clones.mjs`): comments, imports and blank or brace-only lines removed; sliding windows hashed. "Normalized" also replaces identifiers, strings and numbers.

| Scope | Files | Lines kept | 30-line exact | 30-line normalized | 12-line normalized |
|---|---:|---:|---:|---:|---:|
| server/services, server/routes, shared, client/src/lib, client/src/hooks | 4,138 | 422,638 | 0.56% (2,350 lines) | 2.39% (10,093) | 15.92% (67,302) |
| server + shared | 4,382 | 448,001 | 0.52% | 2.55% | — |
| server + shared + client/src | 8,344 | 910,645 | 3.01% (27,368) | 8.87% (80,744) | — |

Backend code has little large-block copy-paste. Most 30-line duplication is in client pages (the gap between 2.5% and 8.9%). The 12-line figure shows many repeated short patterns in the backend.

Top backend clone clusters (30-line normalized):

| Dup. lines | Files | Cluster |
|---:|---:|---|
| 482 | 4 | `services/factory/post-offload-charge/{cascade…SupplierCost, compute…NewCost, lockAndUpdate…, sync…DaybookEntry}.ts` — the same 15-field inline type literal repeated once per parameter, an artefact of the mechanical file split |
| 308 | 7 | Factory customer statement PDF, raw-stock offload and PO import step files |
| 260 | 5 | `routes/sp/spGoldenCoast*Settlement*` route files |
| 258 | 2 | `routes/stock/groups-items/categories.ts` and `grades.ts` — identical apart from the entity name |
| 252 | 4 | Factory status-builder and sheet import routes |
| 244 | 2 | `routes/containers/rebuildPurchaseOrderVoucherEntries.ts` and `updatePurchaseOrderVoucherTotal.ts` |
| 243 | 4 | `client/src/lib/factoryApi.ts`, Factory workers import-export, git import templates |
| 215 | 2 | `offload-lifecycle/executeContainerOffloadLifecycleTxDownstreamGuard.ts` and `recordContainerOffloadTx.ts` |
| 344 | 4 | `factoryJsonCargoTrackingService(.Helpers).ts` and `jsonCargoTrackingService(.Helpers).ts` — ERP/Factory twin |
| 166 | 3 | `factory/bales/balesFinalizeRoutes.ts`, `registerBaleReimportRoute.ts`, `factory/stock/postStockEntryInventoryTx.ts` |
| 137 | 3 | `services/accounting/goldenCoast{Equity,}SalesCashSettlement.ts`, `goldenCoastHassanSavingsWithdrawal.ts` |
| 136 | 2 | `routes/stock/merge/bulk-merge-parts.ts` and `registerStockItemMergeCommitRoutes.ts` |
| 122 | 2 | `cashBankRevaluationService.ts` and `cashLedgerAccountSummaryService.ts` |
| 116 | 2 | `routes/admin/registerAccountMigration{Execute,RoundTrip}Routes.ts` |
| 110 | 2 | `routes/containers/containerOffloadLifecycleGuard.ts` and `routes/sp/spOffloadConcurrencyGuard.ts` — ERP/SP twin |
| 82 | 2 | `services/container-tracking/persistence.ts` and `services/factory-container-tracking/persistence.ts` — ERP/Factory twin |
| 80 | 2 | `routes/stats/classifyLegacy{Excel,Live}NetPosition.ts`; a third copy is `helpers/classifyLegacyHistoricalNetPosition.ts`. They differ only in `report: "excel"` or `"live"` |
| 76 | 3 | `services/pos/createPosSaleVoucher.ts`, `pos/edit/rebuildPosSaleUpdate.ts`, `routes/stats/computeNetProfitBalances.ts` |

The top 150 pairs and 80 clusters are in `unify/c30_norm.json`.

ERP/Factory filename twins (same stem with and without `factory`): 36 stems, 115 files (`unify/twins.txt`). Examples: `voucherCorrection` and `factoryVoucherCorrection`, `whatsappRoutes` and `factoryWhatsappRoutes`, `daybookPaginationRoutes` and `factoryDaybookPaginationRoutes`, `payrollWriteSchemas` and `factoryPayrollWriteSchemas`, and the client pages Vouchers, Daybook, Accounts, Customers, Suppliers, Containers, LocationInventory, POS, Dashboard and Settings.

Routes: 981 of 2,604 (38%) are under `/api/factory`. 81 Factory routes have an ERP route with the identical method and path once `/factory` is removed (cost-centers 31, containers 8, bale-products 8, customers 5, suppliers 5, employees 4, container-tracking 4, mix-batches 4).

Same-named functions (`unify/names.mjs`): 17,941 distinct names; 757 defined in more than one file; 121 in five or more; 33 in ten or more.

| Name | Files | Name | Files |
|---|---:|---|---:|
| `money` | 79 (54 server) | `toNumber` | 19 |
| `fmt` | 49 (37 client) | `errorMessage` | 19 |
| `positiveId` | 47 | `getFactoryCompanyId` | 14 |
| `decimal` | 45 | `normalize` | 14 |
| `fail` | 37 | `fmtDate` | 13 |
| `cents` | 30 | `usd` | 13 |
| `authorize` | 26 | `num` | 13 |
| `amount` | 22 | `today` | 12 (11 client) |
| `requiredText` | 20 | `getCompanyId` | 9 |
| `positiveInteger` | 19 | `parsePagination` | 9 |

- Money helpers: 148 server/shared definitions under 21 names (`money`, `cents`, `round2`, `usd`, …). `money` alone has at least 30 signatures with different results: `Decimal → string` at 2 dp, `→ Decimal`, `→ number`, `pn(value).toFixed(4)`, `Number(Number(v).toFixed(2))`, and four zod validators with the same name.
- Client format helpers: 79 definitions under 37 names (`fmt*`, `format*Money|Currency|Amount|Usd|Number|Qty|Kg`).
- Date helpers: 291 distinct date-related function names on the server, 271 on the client, 26 in shared.
- DB handle type aliases on the server: `Queryable` in 35 files, `DatabaseTransaction` 14, `DrizzleTransaction` 8, `Executor` 7, `DbLike` 6.

Shared-layer health:
- 202 type names are declared in both client and server; only 8 of them also exist in `shared/`.
- Client redeclarations of core models: `Location` in 24 files, `StockItem` 17, `Account` 16, `LedgerAccount` 12, `CashAccount` 12, `Employee` 11, `Customer` 9, `Supplier` 7.
- 742 of 3,963 client files import from `@shared`; 150 imports are from `@shared/schema`. `client/src/contracts` holds two files (session contracts only).
- Zod: 1,374 `z.object` definitions in server, 96 in shared, 30 in client. One named schema (`editSchema`) exists on both sides, so client/server schema duplication is low — because the client mostly has no schemas.

## (c) Findings

### U-01 — Stock is four subsystems; the ERP helper is bypassed and Factory has no helper (critical)
- ERP: `adjustInventory` (`server/inventoryHelper.ts`) has 33 call sites in 28 files. Outside it and its sibling `exactValueInventory.ts` there are 23 drizzle and 9 raw writes to `inventory` in 18 files.
  - Live paths that recompute value or average themselves: `services/containers/offload-lifecycle/charge-voucher-sync.ts:214`, `persistContainerOffloadLifecycle.ts:93`, `storage/inventory/stockMovementStorage.ts:104,210,225`, `storage/stock-ops/cost-prices.ts:65`, `services/pos/edit/reverseOriginalSaleInventory.ts:192`, stock merge and unmerge (`routes/stock/merge/*`, 9 writes).
  - Repair and migration: `routes/admin/repair/*`, `routes/sp/spMigrationFinalCutoverInventory.ts`, `routes/vouchers/transfer/fix-sales-inventory.ts`.
  - Dead duplicate: `storage/containers-store/offload.ts` → `receiveOffloadedStockAndDuties.ts` re-implements the weighted-average receipt; `offloadContainer` has no caller (only two comments mention it).
- Factory: `factory_bales` has 90 direct write sites in 73 files, `factory_raw_stock` 36 in 30, `factory_mix_batches` 32 in 26. There is no single mutation function.
- Retail is tight (11 write sites in 10 files). SP has 11 in 11.
- The canonical movement journal is written from one place (`canonical_stock_movements`, 1 site) and is not used by Factory, retail or SP.
- Coordinator's measurement: the write-evidence audit reports 1,348 write routes, 326 touching money or stock tables, and 12 stock writes without journal evidence, at its ceiling of 12.
- Business risk: stock value on reports and the inventory account in the ledger drift apart; a re-priced container changes `inventory.total_value` with rounding that differs from the helper.
- Target: `adjustInventory` and `reverseInventoryByExactValue` as the only writers of `inventory`, with added re-key (merge) and re-value (charge resync) operations; delete `storage/containers-store/offload*`; a `factoryBaleState` service for bale status and cost; then one movement journal for all modules.
- Effort: M for ERP bypasses, L for a Factory bale service, XL for cross-module. Migration risk: high.

### U-02 — About 60 direct `voucher_entries` writers remain beside the posting engine (high)
- Creation is unified: `postBalancedVoucherTx` validates balance, company ownership and period, replays by posting identity and allocates the number (`centralPostingEngine.ts:142-200`). It is reached through `postErpVoucherTx` (76 calls, 58 files), `postFactoryVoucherTx` (62, 44) and direct calls (46, 40).
- Still direct: 52 drizzle inserts into `voucherEntries` in 35 files and 11 raw `INSERT INTO voucher_entries` in 7 files; 9 drizzle and 4 raw inserts into `vouchers`. Largest groups: `routes/containers/*` (15), `services/inventory/creditNote*.ts` (9), `routes/admin/registerAccountMigration*.ts` (4), SP migration (11 raw), `routes/balance-repair/apply.ts` (2), `routes/offloadRoutes.ts` (2).
- These skip engine validation, idempotency and Decimal normalisation. They are still caught by the DB triggers `voucher_entries_balance_guard`, `voucher_entries_closed_period_guard`, `voucher_entries_normalize_currency_before_write` and the audit row triggers (`migrations/0001_baseline_schema.sql:37357-37448`).
- `postFactoryVoucherTx` is also used by ERP container code (`routes/containers` 4, `services/containers` 8, `storage` 7), so the "factory" wrapper is really "multiply-convention" posting.
- `docs/accounting/program-2-posting-path-inventory.json` lists 8 of 12 domains as "legacy-isolated"; the code has since moved them onto the engine. The document is stale.
- Coordinator's measurement: 3 voucher writes without request identity (ceiling 3), 0 unapproved direct voucher creators.
- Business risk: a replayed edit can apply twice; entry rewrites use per-file rounding.
- Target: `replaceVoucherEntriesTx` (exists, 2 callers) as the only entry-rewrite path. Effort: M. Risk: medium.

### U-03 — A Factory transaction is written to three places (high)
- `factory_daybook_entries` (`shared/schema/factory/daybook-fx.ts:40`): `writeDaybookEntry` has 81 calls in 64 files, plus 10 direct inserts in 9 files, including ERP voucher routes (`routes/vouchers/centralPaymentReceiptCreateRoute.ts:130`, `centralJournalCreateRouteHelpers.ts:146`, `services/accounting/postRecurringJournalTx.ts:158`).
- `customer_balances` (`shared/schema/erp/dashboards.ts:65`): 16 write sites in 14 files, almost all Factory (POS, order invoices, dispatch settlement, charges).
- Example: a Factory POS sale inserts `factory_pos_sales`, two `factory_daybook_entries` rows and two `customer_balances` rows and updates `factory_bales` (`routes/factory/employee-pos/pos-financial/posSaleCreateRecords.ts:28-116`, `posSaleCreateWrite.ts:67`); the ledger voucher is posted separately by `accounting/factoryPosReceipt.ts`.
- The balance engine reconciles the gap with "memo lines" for amounts that never reached the ledger (`balances/unpostedMemo.ts`), and Factory customer pages show ledger balance plus memo total (`customers-core/customerLedgerSplit.ts`).
- The daybook stores its own currency, rate and USD amount, so one transaction has two USD figures computed by different code.
- Business risk: daybook totals, customer page balance and trial balance disagree for non-USD or legacy rows.
- Target: derive the Factory daybook and customer statement from `voucher_entries`; keep `customer_balances` read-only for legacy rows. Effort: L. Risk: high.

### U-04 — `suppliers` and 14 Factory tables have two or three Drizzle definitions with different columns (high)
- 15 table names are defined more than once (`unify/dupcols.mjs`). The older definitions lack columns the newer ones have:
  - `suppliers`: `erp/parties.ts` has no `company_id`; `supplierCompanyScope.ts` (`companyScopedSuppliers`) has it. 28 server files still query through the legacy object, 48 use the scoped one.
  - `factory_bale_products`: 17, 19 and 21 columns in three files (missing `name_ar`, `description_ar`, `name_fr`, `description_fr`).
  - `factory_bales`, `customer_order_lines`, `customer_order_bales`, `customer_proforma_lines`, `factory_pos_sale_items` and 8 more: the `factory/*.ts` definition lacks the `_ar` column.
- Legacy supplier reads with no company predicate in the visible query: `server/chat/erpContextStep.ts:76`, `server/lib/aiSnapshots.ts:125`, `routes/chatbot/registerChatbotTransactionSearchRoutes.ts:128`, `routes/registerSupplierProformaExportRoutes.ts:46`. Unverified: whether row-level security or an outer check scopes these.
- Business risk: a writer using the short definition cannot set the newer columns; supplier names may cross companies in chatbot and AI context.
- Target: one definition per table; delete the legacy `suppliers` export. Effort: M. Risk: low.

### U-05 — Two FX rate stores with opposite conventions (high)
- ERP `exchange_rates` is "CFA per 1 USD" (base = amount ÷ rate); Factory `factory_fx_rates` is USD per unit (base = amount × rate at 6 dp). 19 server files read the ERP table, 18 the Factory table, 10 both. `erpRateToDaybookFxRateToUsd` (`currencyAmounts.ts:254`) converts between them.
- The "default to 1" sweep is real: 6 server sites remain (`applyLegacyRebuild.ts:75`, `applyUndo.ts:213`, `routes/accounts/voucher-sidebar.ts:192,208`, `factoryDaybookRoutesHelpers.ts:15`, `retailSupplierPurchaseHistory.ts:256`); the client has 21.
- Currency-specific modules exist beside the general ones: `shared/posCfaMoney.ts`, `shared/posZmwMoney.ts`, `zambiaVoucherRatePolicy.ts`, `zambiaPurchaseCurrencyGuard.ts`, `posZmwRatePolicy.ts`.
- Target: one rate table with an explicit direction column and one resolver. Effort: L. Risk: high.

### U-06 — Reports recompute ledger and stock sums outside the engines (high)
- `balances/ledgerBalanceEngine.ts` says it is the single source of balances; 50 files import it. 98 server files contain their own `SUM(debit…)` over voucher entries; only 3 of them also use the engine. By area: services/accounting 24, routes/sp 13, chat/reports 9, factory 10, services/retail 7, rental 3.
- Stock value: 40 files sum `total_value` or quantity × rate themselves; 17 import `inventory/stockValuation`.
- Net position: three ERP profiles with documented different account filters (`docs/engineering/shared-business-engines-integrity.md`, "Reconciliation gates"), plus Factory, Golden Coast and group versions — 73 files named `*netposition*`.
- Net profit: `routes/stats/*NetProfit*` (9 files), `routes/netProfitExcel*` (4), `routes/reportsNetProfit*` (2), `helpers/calculateIncomeStatementForPeriod.ts`.
- `tests/engine-consolidation.test.ts` does prove, against a database, that the customer readers equal the engine; nothing equivalent exists for suppliers, stock value or net profit.
- Business risk: the same balance, stock value or profit differs between screen, Excel and chatbot.
- Target: `ledgerBalanceEngine` for every balance; one net-position assembler with a profile parameter. Effort: L. Risk: medium.

### U-07 — Supplier, worker, product and container masters are forked per module (high)
- See matrix. `voucher_entries` carries both `supplier_id` and `factory_supplier_id`. Mapping tables cover the split: `stock_item_code_aliases`, `factory_edge_stock_item_map`, `properties_supplier_aliases`.
- `.agents/memory/erp-factory-parallel-systems.md` tells contributors to mirror a file into the other tree instead of generalising.
- Business risk: a supplier serving an ERP and a Factory company has two balances; a fix lands in one tree only.
- Target: one party table with role flags; one container core. Effort: XL. Risk: high.

### U-08 — Seven permission stores and 275 inline role checks behind one manifest (high)
- `config/route-access-manifest.json` has a rule for all 2,609 routes (session auth 2,596; company scope active 1,562, pinned 1,022). 856 routes have `permission: none`; 1,671 have `roles: any`.
- Stores: `erp_user_page_access`, `factory_user_page_access`, `role_feature_permissions`, `user_security_permissions`, access-control V2 (`access_role_rules`, `access_user_overrides`), `sp_permission_grants`, `intercompany_permission_grants`.
- V2 is in "shadow", `releaseAuthorized: false`, restrict-only and inactive unless two environment switches are set (`permissionsV2Activation.ts`).
- Inline role comparisons: 275 lines in 169 server files; 122 lines in 85 client files. 36 route middleware names; 85 exported guard functions.
- Target: a named permission for every route in the manifest; V2 as the single evaluator. Effort: L. Risk: medium.

### U-09 — Client arithmetic, types and request shapes are not shared with the server (medium)
- Server: 0 `parseFloat(` and 923 imports of `server/lib/money`. Client: 1,502 `parseFloat(`, 243 `.toFixed(2)`, 545 `toLocaleString(`, 32 `new Intl.NumberFormat(`, no shared money module.
- 1,409 of 2,604 routes use `validateRequest`; 1,307 handler lines still do `if (!x) return res.status(400)`. Request schemas are not exported to the client.
- Client calls: `fetch(` on 935 lines in 580 files against `apiRequest(` on 718 lines in 364 files. Coordinator's measurement: 613 raw `fetch()` in pages and components and 1,343 route files importing `server/db` directly, both above baseline.
- Business risk: an on-screen total differs by a cent from the posted voucher; API changes are not caught at compile time.
- Target: move `money.ts` to `shared/`; publish request and response schemas from `shared/contracts`. Effort: L. Risk: low.

### U-10 — Four Excel and five PDF mechanisms (medium)
- 215 files build or read workbooks; 63 (29%) reference `shared/universal-excel`. Direct `exceljs` imports: 80 server files, 28 client. `excelHelper`: 33 server, 72 client. SheetJS: 7 server, 4 client, with `XLSX.utils` builders in 17 client files. CSV in 46 files.
- `docs/universal-excel-export/phase-10-release-certification.md` marks all six gates "Not yet certified".
- PDF: pdfkit (26 server files), puppeteer (7), jsPDF (4 client), html2canvas (11), react-to-print (10), `window.print()` (15).
- Coordinator's measurement: the client bundle ships exceljs (930 KB), xlsx (863 KB) and fortune-sheet (2.7 MB); new raw blob downloads appeared in the Properties cutover panels.
- Target: the universal-excel engine for all exports; remove `xlsx` from the client. Effort: L. Risk: low.

### U-11 — Company-specific rules are compiled into shared code (medium)
- "golden coast" is on 3,151 lines in 182 files; 99 files are named `*goldenCoast*` (15 numbered accounting phases). hassan 419 lines / 82 files, hadi 418 / 96, zambia 191 / 61, kinshasa/kitwe/lshi 163 / 58, hmd 106 / 57.
- 29 literal company-ID comparisons (`unify/cid.txt`): IDs 1, 8, 12, 13, 17, 19, contract 52, account 877. Worst: `services/rental/hadiRentalUnlinkService.ts` (8 sites), `routes/rental/shared/accrual*.ts` (5), `routes/registerLedgerMonthlySummaryRoutes.ts:126` (`companyId === 8 && accountId === 877 && year 2026`), `client/src/pages/useDaybookFiltersState.ts:38`.
- `HADI_COMPANY_ID = 8` is declared in three files, while `hadiRentalUnlinkService.ts:128` treats company 1 as "HADI L'SHI".
- Company-type branching: 162 lines in 94 server files, 287 in 119 client files, with no shared predicate. 30 files treat `factory_v2` as Factory; at least 4 check only `"factory"` (`routes/accounts/loadAccountListBalances.ts:68`, `loadVoucherSidebarSources.ts:49`, `client/src/pages/useVouchersFormState.ts:31`, `vouchers/journalform/useJournalFormSetup.ts:30`).
- Golden Coast detection is data-driven (ledger sub-types) but implemented twice (`routes/helpers/intercompanyHelpersHelpers.ts:79`, `routes/sp/spGoldenCoastCutoverFifoRoutesHelpers.ts:37`).
- Time zones are literals: `Asia/Beirut` 24 times, `Africa/Lubumbashi` 19 times. 93 server sites take "today" from `new Date().toISOString()`, which is the UTC date.
- Target: per-company policy rows (rental calendar, FX policy, time zone, account exclusions) and one `companyKind()` helper in `shared/`. Effort: L. Risk: medium.

### U-12 — Migrated history is frozen by one app classifier plus four trigger families; cutovers are still in flight (medium)
- Application level: `server/lib/migratedVoucherGuard.ts` (`voucherMutationBlockReason`, imported by 31 files) recognises SP read-only copies, Golden Coast programme vouchers, intercompany pairs, rental workflow vouchers and retail sack vouchers — by `sourceModule` value or voucher-number prefix.
- SP migration: 11 route files in `routes/sp-migration` and 31 migration files in `routes/sp` remain in the product.
- Properties purchasing cutover: `properties_cutover_voucher_history`, `properties_cutover_po_history`, `properties_purchasing_enrollments`, guarded by DB triggers. Migration 0055 (latest commit) relaxes the lock so lines off the migrated accounts can be edited; migration 0054 merges `IC-HIST-<company>-<item>` placeholder stock items into real codes and adds aliases.
- Intercompany legacy guards (`intercompany_legacy_*` triggers), account statement handover (`account_statement_handover_voucher_guard`, 10 service files), Golden Coast cutover vouchers (`GC-CUTOVER-20260901`), Factory dispatch voucher guards.
- 50 files in `services/intercompany` are named cutover, rehearsal, historical or legacy.
- Dual-read today: Properties reads its own POs plus the original company's frozen history; Factory customer balances read ledger plus `customer_balances` memo; suppliers read through two table definitions.
- Business risk: locks keyed on a voucher-number prefix break if numbering changes; a direct entry writer (U-02) that does not call the app classifier is stopped only where a trigger family covers that programme. The memory note `migrated-readonly-voucher-guard.md` records that such a bypass already happened once.
- Target: one `voucher_locks` table with a reason code and one trigger. Effort: M. Risk: medium.

### U-13 — Soft delete, audit and numbering have several conventions (medium)
- Soft delete: 29 of 528 tables have `deleted_at`. The filter is hand-written 1,797 times; the `notDeleted` helper has 2 uses. Other tombstones: `active`, `voided_at`, `cancelled_at` and `canceled_at` (both spellings), `archived_at`, `is_archived`. Hard deletes: 496 `.delete(` and 167 `DELETE FROM`.
- Audit: `logAudit` 172 calls, `writeAuditEvent` 122, 47 direct `audit_log` inserts in 44 files, 6 module audit tables.
- Numbering: 6 voucher numbers are still built from `Date.now()` (`containerSalesService.ts:95`, `registerStockTransferImportCommitRoutes.ts:156`, `import/po-import.ts:91`, `import/poImportPoStep.ts:143`, `transfers/simpleCompanyTransferService.ts:85`, `sp-migration/spMigrationSetupRoutes.ts:154`); 7 sequence tables.
- Effort: M each. Risk: low.

### U-14 — API envelopes are consistent on error, mixed on success (low)
- Errors: 7,438 single-line `res.status(4xx|5xx).json(` sites; 6,595 (89%) `{ message }`, 232 `{ code, … }`, 25 `{ error }`. 256 custom `Error` classes; 1,904 `throw new Error(`.
- Success: bare variable 779, `{ success: true }` 134, `{ message }` 96, `{ ok: true }` 80, bare array literal 40, `{ data }` 3.
- Pagination: `limit` 51, `page` 37, `offset` 32, `pageSize` 27, `cursor` 11; response keys `totalPages` 17, `totalRows` 8, `nextCursor` 8, `totalCount` 3.
- Paths are uniformly kebab-case with camelCase params. PATCH 181 against PUT 92. 53 paths carry `/vN` (`/api/factory/v5` 40, `v3` 11, `v2` 2) and 14 carry `-vN` (`permissions-v2` 13). These are feature generations kept side by side, not API versions.
- Target: one success envelope and `lib/listPagination.ts` everywhere. Effort: M. Risk: low.

### U-15 — The certification scripts prove wiring, not behaviour (medium)
- `scripts/verify-unified-accounting.mjs`: only `existsSync` and `source.includes(fragment)`. Several required strings assert the feature is off: `UNIFIED_FINANCIAL_POSTING_CERTIFIED = false`, `UNIFIED_FINANCIAL_POSTING_RELEASED = false`, `PERPETUAL_INVENTORY_POSTING_READY = false`, `METADATA_ENTRY_REFERENCES_COMPATIBLE = false`. Its header says "NOT an accounting, security or runtime test".
- `scripts/verify-factory-unification.mjs`: compares 62 registry pages and 151 route paths with a fixture, checks about 20 string fragments and that 8 test files contain `describe(`. It prints `runtimeTestsExecuted: false`. Its subject is UI navigation, cache keys and permissions, not business logic.
- `scripts/verify-properties-unification.mjs`: 27 `includes` checks on rental permission and UI files; it pins a cutoff date and one company's ID and code.
- `scripts/unification-certification.json`: 7 domains with test paths, source paths and policy flags. It records no results.
- `docs/factory-unification/execution-tracker.md`: every phase is "SOURCE DONE — RUNTIME UNVERIFIED"; phase 2 is open; phase 8 is "NO-GO pending manual acceptance".
- Real behavioural evidence does exist elsewhere: `tests/erp-writers-engine.test.ts` (19 tests) and `tests/factory-writers-engine.test.ts` (20) post through the engine against a database, one representative writer per group.
- Left unverified by any script: equal balances across reports, a single stock writer, FX parity between ERP and Factory, ledger-to-daybook parity.

## (d) What is unified and good

- One posting engine for voucher creation across ERP, Factory, rental, retail, SP, intercompany and edge, with deterministic idempotency, gapless numbering and a rounding account, backed by database tests.
- Database guards apply to every writer, including the bypasses: deferred balance trigger, closed-period triggers on both tables, currency normalisation, row-level audit, opening-balance locks.
- Customers: Factory CRUD (`routes/factory/customers-core/crud.ts:15`) and retail lookup call the same `customerService`; a test proves customer readers equal the balance engine.
- Server money arithmetic: no `parseFloat`; `lib/money.ts` (`MoneyDecimal`, 40-digit precision) imported 923 times.
- Only 6 server "default FX rate to 1" sites remain.
- One Factory daybook writer replaced eight copies; one WhatsApp service; one access manifest covering every route; uniform route naming; 89% uniform error shape.
- Large-block duplication in backend code is low (0.5% exact at 30 lines).
- The repository's own trackers are candid about what is not verified.

## Not checked

- Runtime parity of any report pair.
- Whether row-level security scopes the legacy `suppliers` reads in U-04.
- Retail and SP costing internals beyond write-site counts.
- Client page duplication (the UI auditor's scope).
