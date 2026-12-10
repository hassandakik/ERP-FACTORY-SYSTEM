# Module recomposition (audit items 4.1 / 4.2)

Source: `artifacts/engineering/system-audit-20261209/audit-architecture.md`.
Numbers come from `node scripts/measure-module-shape.mjs [--ref <commit>] <paths>`:

- **files / lines**: non-test `.ts`/`.tsx` files in the module.
- **largest hook return**: the biggest object literal a `use*()` hook returns, including nested literals.
- **cross-file props**: total JSX attributes on elements whose component is imported from another file of
  the same module (a spread counts as 1); **largest element** is the most on one element.
- **largest Props interface**: the most members in one `*Props` interface.

## Payroll (client)

Paths: `client/src/pages/payroll/Payroll.tsx`, `client/src/pages/payroll/**`, `client/src/lib/api/payrollReads.ts`.

| Metric                    | Before                          | After                                               |
| ------------------------- | ------------------------------- | --------------------------------------------------- |
| files                     | 68                              | 74                                                  |
| lines                     | 11,338                          | 9,853                                               |
| largest hook return       | 154 (`usePayrollState`)         | 41 (`useAdvancesTabState`, untouched)<sup>1</sup>   |
| cross-file props          | 550                             | 252                                                 |
| largest element           | 56 (`<BulkDialogs>` in PayrollView) | 18 (`<BonusDialogTabsContent>`)                 |
| largest Props interface   | 56 (`BulkDialogsProps`)         | 36 (`BonusDialogProps`, one dialog's own fields)    |
| pass-through model layers | 4 (State → StateAndForms → BaseModel → Model) | 0                                     |
| `useState` in one hook    | 77                              | 8 (`useAdvancesTabData`, untouched); new hooks ≤ 7 |

<sup>1</sup> Among the hooks written in this step the largest return is the bonus dialog's 35-field
`dialogProps` (assembled from the sales-tab and bales-tab sub-hooks); the feature hooks return
`{ tabProps, dialogs }`. Every new hook is under the code-shape thresholds (120 lines, 25 return keys).

### Before

`Payroll.tsx` → `usePayrollModel` → `usePayrollBaseModel` → `usePayrollStateAndForms` → `usePayrollState`
(77 `useState`, a 154-key return). Mutation hooks (`usePayrollBalanceActions`, `usePayrollBulkActions`,
`usePayrollEmployeeMutations`, `usePayrollWorkerMutations`, …) each took the whole state bag and returned
more keys into the same model. `PayrollView` received the model and fanned it out into untyped prop bags
(`BulkDialogs` 56 props). The edit-employee form loader lived inside the deposit hook; the worker-group
create mutation lived inside a dialog component.

### After

`Payroll.tsx` is the composition root:

```
usePayrollActionEnv()      apiRequest, companyId, toast, record-change access (typed PayrollActionEnv)
usePayrollDirectory()      read-only lists (staff, groups, accounts, locations) – 13 typed fields
useEmployeeStatement()     statement dialog state + query → { openStatement, dialogProps }
usePayrollEmployeesFeature(env, directory, openStatement) → { tabProps, dialogs }
  ├ useEmployeeListFilter, useEmployeeBalanceDialogs (deposit/withdrawal),
  ├ usePendingBonuses + useEmployeeBonusDialog, useBulkSalaryDeposit, useBulkWithdrawal, useBulkBonus,
  └ useEmployeeGroups, useEmployeeRecords (+ useEditEmployeeLoader)
usePayrollWorkersFeature(env, directory, openStatement)   → { tabProps, dialogs }
  └ useWorkerRecords, useWorkerGroups, useWorkerPayments, useWorkerDeduction
PayrollView                 layout only: { employeesTab, workersTab, advancesTab, dialogs }
```

Each hook owns its own state and returns either an `open*` callback plus a typed `dialogProps`/`controller`
(interfaces in the hook file or `payrollContracts.ts`). The page-level raw `fetch` reads moved to
`client/src/lib/api/payrollReads.ts` with the same semantics.

Tests: `tests/ui/payroll-feature-hooks.test.tsx` (new, hook boundaries), plus the existing
`payroll-page-behavior`, `erp-payroll-url-tabs`, `payroll-bonus-location-views`, `form-dialog-migrated`,
`split-pages`, `erp-run-payroll-*`, page-mount suites.

Behaviour notes: no intended change. Dead state removed (`workerGroupMemberSelections`); the
statement-expanded reset now happens synchronously when a statement is opened instead of in an effect;
dialog mount order changed (portals, not visible).

## Payroll (server, item 4.2)

Paths: `server/routes/{erp-payroll,factory-payroll,payroll}/**`, `server/services/payroll/**`.
Counts are files, measured by the extended `scripts/audit-layering-debt-ratchet.mjs` on those route folders.

| Metric                                            | Before (fba8e85f) | After |
| ------------------------------------------------- | ----------------- | ----- |
| route files using the `{ done, value }` sentinel  | 10                | 0     |
| route files writing to the db (`route-business-logic`) | 32           | 29    |
| route files importing `server/db` (`route-db`)    | 57                | 48    |
| longest route handler                             | 292 lines (`PATCH /api/payroll/runs/:id`) | 263 (`registerPayrollEmployeeDepositRoutes`, untouched) |

Step chains removed (each became one service with typed input/output that throws
`PayrollServiceError` — an `HttpError` carrying optional extra body fields — instead of answering
through `res`):

| Route | Before | After |
| ----- | ------ | ----- |
| `PATCH /api/payroll/runs/:id` | 292-line handler (pay + draft update, inline SQL) | `services/payroll/erpPayrollRunUpdate.ts`: `payErpPayrollRun`, `updateErpPayrollRunDraft`, `loadErpPayrollRun` |
| `PATCH /api/factory/payroll/:id` | `loadFactoryPayrollForUpdate(req,res)` → `resolveFactoryPayrollProductionBonus(…,res)` → `computeFactoryPayrollUpdate(…,res)` → 150-line transaction | `services/payroll/factoryPayrollUpdate.ts`: `updateFactoryPayroll(db, { id, companyId, changes, clientDate, actor })` (plan → transaction → audit) |
| `POST /api/factory/payrolls/generate-bulk` | `payrollGenerateStep1(req,res)` → `payrollGenerateStep2(…)` → transaction | `services/payroll/factoryPayrollBulkGeneration.ts`: `generateBulkFactoryPayrolls({ companyId, request, actorSource })` |
| `GET /api/factory/workers/:id/statement-pdf` | `loadWorkerStatementData(req,res)` sentinel | `services/payroll/workerStatementData.ts`: `loadWorkerStatementData({ companyId, workerId, startDate, endDate })` |

Helpers that services needed moved from routes to `server/services/payroll/`: `payrollPaymentCurrency.ts`,
`nativePayrollRun.ts`, `payrollRunItems.ts` (was `runsHelpers.ts`), `payrollGenerationJournal.ts` (was
`core/generateJournal.ts`, now takes a session actor source instead of `req`), `workerStatementEntries.ts`.

Guard: `scripts/audit-layering-debt-ratchet.mjs` gained `route-step-chain` and `route-business-logic`
(per-file, may only fall; baseline 291 and 650 files repo-wide). `scripts/audit-write-route-coverage.mjs`
counts `payErpPayrollRun` / `generateBulkFactoryPayrolls` as voucher posting so the two routes stay in the
sensitive write-route sweep after their writes left the route files.

Tests: `tests/payroll-services-boundary.test.ts` (new: services refuse with typed errors and no request),
`tests/layering-debt-ratchet.test.ts` (new checks), plus the existing route suites
(`erp-payroll-run-lifecycle-write-routes`, `backend-coverage-payroll-lifecycle`,
`backend-payroll-bulk-generation`, `payroll-worker-statement-coverage`,
`factory-payroll-production-bonus-decision-coverage`, `factory-payroll-tenant-scope`, …).

Left in route files (counted by the guard): 29 payroll route files still write to the database
themselves (advances, repayments, deposits/withdrawals, bonuses, run lifecycle, mark-paid, undo/delete).
Services still import a few route-level helpers (`routes/payroll/core/_helpers`,
`routes/payroll/_payrollAccountingHelper`, `routes/helpers/auditHelpers`, `routes/helpers/companyOwnership`);
moving those is the next step.

## POS (client, item 4.1)

Paths: the import closure of `client/src/pages/pos/POS.tsx` inside `client/src/pages/pos` (the ERP POS sale
screen; Retail POS, daybook, price list, transfers and imports are separate pages), plus
`client/src/lib/api/posSaleReads.ts`. Whole-folder numbers are given for reference.

| Metric                    | Before (20451ea8)                          | After                                                  |
| ------------------------- | ------------------------------------------ | ------------------------------------------------------ |
| files                     | 62                                         | 63                                                     |
| lines                     | 9,224                                      | 7,618                                                  |
| largest hook return       | 109 (`usePOSBaseState`)                    | 16 (`usePosSaleSession`, the read-only session)        |
| cross-file props          | 345                                        | 171                                                    |
| largest element           | 41 (`<PosMobileLayout>` in POSSaleView)    | 9 (`<PosSaleSubmitButton>` in PosMobileLayout)         |
| largest Props interface   | 41 (`PosMobileLayoutProps`)                | 22 (`SaleGridProps`, untouched)                        |
| pass-through model layers | 4 (POSUsePOSState → usePOSSaleSetup → usePOSSaleState → usePOSBaseState) | 0                   |
| action argument bag       | 74 fields (`UsePOSActionsArgs`) → 57 (`PosHandlersParams`) → 43 (`usePosCheckout`) | none     |
| whole `client/src/pages/pos` | 170 files, 26,522 lines, hook return 109, cross-file props 846, element 41 | 171 files, 24,916 lines, 68 (`usePosPriceListModel`, untouched), 672, 29 (Retail, untouched) |

### Before

`POS.tsx` → `usePOSState` → `usePOSSaleSetup` → `usePOSSaleState` → `usePOSBaseState` (→ `usePosState`, 30
`useState`, a 70-key return; `usePosQueries`), assembled by `buildPOSStateResult` (106 keys). `usePOSActions`
took a 74-field argument bag and fanned it into `usePOSActionHandlers` → `usePosHandlers` (57 params) →
`usePosCheckout` (43 params) and `usePosMutations`. `POSSaleView` spread the bag into `POSHeader`,
`PosCheckoutStrip`, the desktop workspace, `PosMobileLayout` (41 props) and `POSSaleDialogs` (31 props), whose
open/close state lived in the page state.

### After

`POS.tsx` is the composition root over feature hooks in `client/src/pages/pos/sale/`, talking through the
types in `sale/posSaleContracts.ts`:

```
usePosSaleSession(props)      who sells, where (PosLocationChoice), edit voucher, company rules, Golden Coast gate
usePosSettlement(session)     sale date, cash/bank/credit account, customer (PosSettlementController)
usePosSaleCurrency(…)         grid currency and rate; pure resolvePosSaleCurrency()
usePosCart(…)                 lines + note (PosCart)
usePosInventory(location)     stock to sell from, last sold prices
useZeroStockAlert()           { setItemName, setOpen, dialogProps }
usePosSaleGrid(…)             line editing (PosLineEditing) + { desktop: { gridProps, pickerProps } }
usePosDrafts(…)               { header, dialogProps, resetForNewSale } (autosave, today's draft, load)
usePosReceipt(session, onNew) print dialog + WhatsApp (usePosWhatsApp owns its send state)
usePosStockReport(…)          { open, dialogProps, templateProps }
usePosSaleCheckout(…)         { action: PosSaveAction, renewRequestId }; pure preparePosSale()
usePosSaleExports(…)          header spreadsheet exports
POSSaleGate → POSSaleView     layout only: { header, settings, goldenCoast, desktop, mobile, dialogs }
```

`POSHeader`, `PosCheckoutStrip`, `PosMobileCustomerSection` and `PosMobileLayout` take the grouped contracts
(`sale`, `location`, `settlement`, `lines`, `cart`, `save`, `drafts`) instead of flat bags; the customer
combobox popovers own their open state. The save check is the pure `preparePosSale()` (same checks in the same
order, same messages). Raw `fetch` reads moved to `client/src/lib/api/posSaleReads.ts` (same semantics) and the
screen's URLs to `API.<group>.<name>.path` (new `pos`, `sp`, `companySettings`, `locations.mine` entries; keys
byte-identical).

Tests: `tests/ui/pos/erp-pos-cashier.test.tsx` (new: real page, cashier without a shop; cashier sale to the
first shop's cash account inside the open shift), `tests/ui/pos/pos-sale-boundaries.test.tsx` (new:
`preparePosSale`, `resolvePosSaleCurrency`, `usePosWhatsApp` after-sale status), plus the existing ERP POS
page suites (`erp-pos-sale`, `-edit`, `-currency`, `-keyboard`, `-autosave`, `-after-sale`), `pos-mutations`,
`golden-coast-pos-contract`, `pos-full-screen-edit-*`, `mobile-responsive-pos`, `pos-mobile-cart-behavior`,
`POSHeader.mobile-drafts`; 50 files / 338 tests.

Behaviour notes: no intended change. Dead state removed (`mobileTab`, `saleJustCompleted`, never read); the
`dailyExchangeRate` argument of the save check went (it always equalled `exchangeRate`); effects run in feature
order rather than one hook's order (independent state); a customer popover's open state resets when the credit
toggle unmounts it.

## POS (server, item 4.2)

Paths: `server/routes/factory/employee-pos/pos-financial/**` (factory POS sale), `server/routes/import/registerPosImportRoutes.ts`
(POS Excel import); services in `server/services/factory/factoryPosSale/` and `server/services/pos/posImport/`.

| Metric                                                  | Before (20451ea8) | After |
| ------------------------------------------------------- | ----------------- | ----- |
| POS route files using the `{ done, value }` sentinel    | 7                 | 0     |
| POS sale/import route files writing to the db           | 6                 | 0     |
| repo-wide `route-step-chain` / `route-business-logic` / `route-db` | 291 / 650 / 1326 | 284 / 644 / 1317 |
| longest POS sale handler                                | ~240 lines (`PUT /api/factory/pos/sales/:id`) | ~20 |

| Route | Before | After |
| ----- | ------ | ----- |
| `POST /api/factory/pos/sale` | `preparePosSaleCreate(req,res)` → `parsePosSaleRequest(req,res)` sentinel, `saleRateOrRefuse(res,…)`; writes in `posSaleCreateWrite(tx, req, …)` | `prepareFactoryPosSale({ companyId, userId, body, session, clientDate, refSac })` → `createFactoryPosSaleTx(tx, actorName, sale, number)` |
| `PUT /api/factory/pos/sales/:id` | `loadEditablePosSale(req,res)` sentinel + 200-line transaction in the handler | `updateFactoryPosSale({ companyId, saleId, body, session })` = `planFactoryPosSaleEdit` + one function per step |
| `DELETE /api/factory/pos/sales/:id` | 90-line handler with the transaction | `voidFactoryPosSale({ companyId, saleId, actor, refSac })` |
| `POST /api/pos-import/import` | `validatePosImportRequest(req,res)` sentinel → `postPosImportSale(…, req, res)` (answered itself) | `preparePosImport({ companyId, body })` → `postPosImport(prepared, actor)` returns the body; the WhatsApp send is `sendPosImportToWhatsApp` |

Refusals are thrown, not sent: `FactoryPosSaleRefusalError` (status + `{ message[, code] }`, rendered by the
existing `sendSaleError`; the factory page guard's 403 keeps its `{ message, code }` body through
`FactoryPosAccessDeniedError`) and `HttpError(400)` for the import (rendered by the route's existing catch).
Writes still go through `factoryStockState`, `factoryPosSaleBales`, the inventory services and the posting
engine (`postFactoryPosReceiptTx`, `postErpVoucherTx`). `scripts/audit-write-route-coverage.mjs` counts
`createFactoryPosSaleTx` / `updateFactoryPosSale` / `voidFactoryPosSale` / `postPosImport` as voucher posting
so the six routes stay in the sensitive write-route sweep.

Tests: `tests/pos-services-boundary.test.ts` (new: services refuse with typed errors and no request), plus the
route suites `factory-pos-sale-edit-db`, `factory-pos-sale-lifecycle`, `pos-sale-write`, `factory-pos-commission`,
`factory-ref-sac-report-db`, `operational-voucher-idempotency`, `ledger-account-body-scope`, `factory-cost-basis`,
`accounting-request-identity-rules`, `mali-pos-cfa-posting`, `xlsx-import`, `voucher-path*`, `body-id-tenant-scope`,
`write-route-guard-sweep`.

Behaviour notes: statuses and bodies unchanged. Pre-write refusals are no longer logged as errors (they were
answered without logging before; refusals thrown inside the transaction were logged and now are not either).

Left: the Golden Coast POS sale (`server/routes/sp/golden-coast-pos-sale-registration/postGoldenCoastPosSale.ts`, `spGoldenCoastPosSaleRoutes.ts`)
still uses the sentinel; Retail POS routes (`server/routes/pos/retail*`, `registerRetail*`), POS container
tracking, intercompany POS config and the transfer destination approval still write from route files; the
factory production-position and worker-category routes in `pos-financial/` are not POS sales and were not moved.
`factoryPosSaleAmounts.ts` still imports `routes/helpers/companyOwnership`.
## Location Inventory (client)

Paths: `client/src/pages/LocationInventory*.tsx`, `client/src/pages/location-inventory/**`,
`client/src/lib/api/locationInventoryReads.ts` (before: the same globs plus `pages/useLocationInventoryData.ts` and
`pages/useLocationInventoryModel.ts`).

| Metric                    | Before (20451ea8)                                | After                                                    |
| ------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| files                     | 69                                               | 70                                                       |
| lines                     | 9,788                                            | 8,520                                                    |
| largest hook return       | 114 (`useLocationInventoryModel`)                | 34 (`useStockMovementDialogState`, untouched)<sup>1</sup> |
| cross-file props          | 665                                              | 339                                                      |
| largest element           | 72 (`<LocationInventoryContent>` in the page)    | 27 (`<StockGroupsViewContent>`, untouched)               |
| largest Props interface   | 39 (`LocationDialogsProps`)                      | 20 (`CombinedStockViewProps`, untouched)                 |
| pass-through model layers | 4 (State → Data → Model → page, then Content → LocationList and DialogsHost → LocationDialogs → LocationDialogsView) | 0 |
| raw `fetch(` in pages     | 8                                                | 0 (reads in `lib/api/locationInventoryReads.ts`)         |

<sup>1</sup> Among the hooks written in this step the largest return is 15 keys (`useLocationSelection`,
`useAllStockView`, and the WhatsApp dialog's `dialogProps`); every new hook is under the code-shape thresholds.

### Before

`LocationInventory.tsx` → `useLocationInventoryModel` → `useLocationInventoryData` → `useLocationInventoryState`
(all page and dialog state, 80-key return) + `useLocationInventoryQueries` + `useLocationInventoryMutations`.
The page destructured 114 values and re-forwarded them: 72 props to `LocationInventoryContent`, which passed 54 to
`LocationInventoryLocationList`; 39 to `LocationInventoryLocationDialogsHost` → `LocationInventoryLocationDialogs`
→ `LocationDialogs` (re-export) → `LocationDialogsView`. The WhatsApp group list was read in two places (the
page-level loader and a disabled observer in the dialog for its error and retry).

### After

`LocationInventory.tsx` is the composition root:

```
useLocationStockFilters()   group/item search and category filters, selected row     (LocationStockFilters)
useLocationPeriod()         from/as-of dates and the zero-stock toggle               (LocationPeriod)
useLocationSelection(companyId, filters)  open location/group, all-stock/negative toggles, company reset,
                            selectLocation / backToLocation / replaceLocation / clearLocation (LocationSelection)
useLocationDirectory(...)   locations, categories, WhatsApp capability, negative stock (LocationDirectory)
useLocationStock(...)       current/opening/closing reads + group summaries + canViewCost
useAllStockView(companyId, showAllStock)  all-stock filters, full read, combined rows
useCreateLocationDialog / useRenameLocationDialog / useWhatsappGroupDialog /
useDeleteLocationDialog / useArchiveGroupDialog / useStockMovementDrill   → { open, dialogProps }
LocationInventoryBrowser    overview | LocationGroupsPane | LocationGroupItemsPane | LocationAllItemsPane
```

Views take typed slices (`selection`, `filters`, `period`, `stock`, `directory`, `actions`) from
`location-inventory/locationInventoryFeatureTypes.ts`; `StockGroupsView`, `StockGroupItemsView` and `AllItemsView`
take the same slices instead of 31/22/18 loose props. Each dialog hook owns its state, request and toast; dialogs
render from one `dialogProps` spread. Navigation and currency formatting are read where they are used. Page reads
moved to `lib/api/locationInventoryReads.ts` with the same semantics (plain `fetch` with the session cookie, same
error texts); the page's API paths live there too (`LOCATION_INVENTORY_PATHS`).

Tests: `tests/ui/location-inventory-feature-hooks.test.tsx` (new: selection resets, company reset, WhatsApp
dialog read gating/preset/save, rename PATCH body, delete), plus the existing `tests/ui/inventory/*`
(page, groups, all-stock, dialogs, WhatsApp, phone), `location-inventory-current-group`,
`stock-group-overview-headers`, `inventory-stock-query-link` and the page-mount suites.

Behaviour notes: no intended change. The WhatsApp group list now has one query observer (same key, options and
error text) instead of two; invalidations after writes are explicitly fire-and-forget (`void`), as they were.
Dialog mount order is unchanged.

## Location Inventory (server, item 4.2)

Paths: `server/routes/location/**`, `server/services/locations/**`.
Counts are files, from the `layering-debt` and `code-shape-ratchet` baselines for `server/routes/location/`.

| Metric                                                  | Before (20451ea8) | After |
| ------------------------------------------------------- | ----------------- | ----- |
| route files using the `{ done, value }` sentinel        | 0                 | 0     |
| route files writing to the db (`route-business-logic`)  | 5                 | 1 (`locationWhatsappScheduleRoutes`, untouched) |
| route files importing `server/db` (`route-db`)          | 12                | 7     |
| route files over the long-function threshold           | 7                 | 5     |
| longest location write handler                          | ~120 lines (legacy `PATCH /api/locations/:id`) | 20 lines |

The location writes had no step chains, but their handlers and the route-level helper files
(`locationDetailWrites.ts`, `locationWhatsAppSettingsWrite.ts`) held the reads, refusals, transactions and audit
rows. They moved to services with explicit inputs (`companyId`, the raw `locationIdParam`, the validated body, a
`LocationActor`) that return the response value or throw `LocationServiceError` (an `HttpError` whose `body()` is
`{ code, message }` for coded refusals, the same as `apiError`, else `{ message, ...details }`):

| Route | Service |
| ----- | ------- |
| `DELETE /api/locations/:id` | `locationArchive.ts`: `archiveCompanyLocation` (stock counts → 409 with `inventoryRows`/`inStockBales`, archive + audit in one transaction) |
| `POST /api/locations`, `GET /api/locations/:id`, `PATCH /api/locations/:id` | `locationRecords.ts`: `createCompanyLocation`, `getCompanyLocationDetail`, `renameCompanyLocation`; `locationCreateFailure` still maps database errors on create |
| `PUT …/whatsapp-settings`, `POST …/whatsapp-test` | `locationWhatsAppSettingsService.ts`: `saveLocationWhatsAppSettings`, `sendLocationWhatsAppTest`, `resolveVerifiedWhatsAppGroup` |
| legacy `PATCH /api/locations/:id` (with `whatsappGroupChatId`) | `locationWhatsAppLegacyService.ts`: `updateLegacyLocationWhatsAppGroup` |

`locationWhatsAppSettingsStore.ts` holds the settings read (`getLocationWhatsAppSettingsMap`) and the response
merge used by the list, detail and save routes. Handlers call one service and answer through
`routes/location/locationServiceAnswers.ts` (`locationActor(req)`, `answerLocationRefusal(res, error)`); their
middleware chains, registration order and error answers are unchanged, so the route manifest is unchanged.

Tests: `tests/location-services-db.test.ts` (new, real database, no mocks: archive refusals/409 counts/audit row,
create and rename refusals, legacy group clear + rename + audit and its not-a-group refusal), plus the existing
`location-crud-routes-coverage`, `erp-stock-paths` (delete 409), `location-inventory-routes-coverage`,
`location-whatsapp-*`, `route-manifest`, `priority-route-handler-sweep` and `auth-import-export-route-guards`.

Behaviour notes: no intended change in statuses or bodies. Refusals that were early returns are now thrown and
answered before the generic error mapping, so they still are not logged as errors. The legacy route now verifies
the group through the shared `resolveVerifiedWhatsAppGroup` (same three refusal texts, still 400).

Left in route files: `locationWhatsappScheduleRoutes.ts` still writes to the database; the read routes
(inventory, reports, delivery history) still import `server/db`.

## Stock Items (client)

Paths: `client/src/pages/stock-hub/StockItems.tsx`, `client/src/pages/stockitems/**`, `client/src/lib/api/stockItemsReads.ts`.

| Metric                    | Before (20451ea8)                 | After                                                |
| ------------------------- | --------------------------------- | ---------------------------------------------------- |
| files                     | 24                                | 24                                                   |
| lines                     | 3,674                             | 2,836                                                |
| largest hook return       | 101 (`useStockItems`)             | 15 (`useStockItemsFilters`, the filter slice)        |
| cross-file props          | 130                               | 63                                                   |
| largest element           | 22 (`<StockItemsViewErpListTableSection>`) | 5 (`<StockItemsFilterBar>`)                 |
| largest Props interface   | 0 (props were `Pick<>`s of the model) | 6 (`StockItemsListProps`, six typed slices)      |
| pass-through model layers | 5 (UiState → Queries → PageState → CoreState → useStockItems → ViewState) | 0 |
| `useState` in one hook    | 25 (`useStockItemsUiState`)       | 5 (`useAdjustStockDialog`)                           |
| raw `fetch` in the page   | 6                                 | 0                                                    |

### Before

`StockItems.tsx` → `useStockItems` (101 keys) → `useStockItemsCoreState` (93) → `useStockItemsPageState` (92) →
`useStockItemsUiState` (75, 25 `useState`) + `useStockItemsQueries`; `useStockItemsCategoryActions` and
`useStockItemsExport` took `Pick<>`s of that bag. `StockItemsView` re-read the whole model through
`useStockItemsViewState` (51 keys) and fanned it out as loose props; `StockItemsDialogs` destructured 50 keys from the
model for six dialogs, and the header filter took the whole model.

### After

```
StockItems.tsx (composition root)
useStockItemsFilters(companyId)          search, filters, page (StockItemsFilterState)
useStockItemsPage(companyId, filters)    the server page, load state, alias map (StockItemsPage)
useStockItemLookups()                    groups, grades, categories, locations + name lookups
useStockItemSelection(displayItems)      checked ids, select all/one, clear
useStockRateVisibility(companyId)        page access → hide stock rates
useStockItemRecordDialogs / useDeleteStockItemsDialog / useAssignCategoryDialog /
useAdjustStockDialog / useManageGradesDialog / useManageCategoriesDialog   → { open, dialogProps }
useStockItemsExports({ companyName, filters, lookups, allowStockRates })   → { exportStockItems, exportSalesHistory, exporting }
StockItemsToolbar(selectedCount, recordChanges, actions, exports) · StockItemsMetrics ·
StockItemsFilterBar(companyId, filters, lookups, viewMode) · StockItemsListContent(list, …)
```

The table, grid and phone list take one `StockItemsListProps` (`page`, `filters`, `lookups`, `selection`,
`rowActions`, `recordChanges`) from `stockitems/stockItemsFeatureTypes.ts`; the header filter takes the filter
slice and the company id. Each dialog hook owns its state, request and toast. The assign-category and adjust-stock
forms share `StockItemFormDialogs.tsx` (the one file the `ad-hoc-dialog-form` baseline allows; moving them onto
`FormDialog` would add the discard prompt and field validation, a behaviour change left for later). Page reads and
paths moved to `lib/api/stockItemsReads.ts` with the same semantics (plain `fetch` with the session cookie, same
error texts).

Tests: `tests/ui/stock-items-feature-hooks.test.tsx` (new: filters → request query, alias map and page selection,
delete/assign dialogs send the checked ids and clear them, adjust dialog reads items on open, refuses a bad form and
resets after saving, grades dialog open/create/rename/delete), plus the existing `tests/ui/inventory/stock-items-*`,
`stock-workspace-behavior`, `erp-unification-behavior` and the page-mount suites.

Behaviour notes: no intended change. Unused `activeCount`/`inactiveCount` were dropped; invalidations after writes
are explicitly fire-and-forget (`void`), as they were. `scripts/audit-ux-module-consistency.mjs` now finds the
persisted filter contract in `StockItems.tsx` and the reset control in `StockItemsFilterBar.tsx`.

## Stock Items (server, item 4.2)

Paths: `server/routes/stock/groups-items/**`, `server/routes/stock/merge/**`, `server/services/stockItems/**`.
Counts are files, from the `layering-debt` and `code-shape-ratchet` baselines (groups-items / merge).

| Metric                                                  | Before (20451ea8) | After  |
| ------------------------------------------------------- | ----------------- | ------ |
| route files using the `{ done, value }` sentinel        | 0 / 2             | 0 / 0  |
| route files writing to the db (`route-business-logic`)  | 5 / 6             | 2 / 5  |
| route files importing `server/db` (`route-db`)          | 7 / 10            | 4 / 8  |
| route files over the long-function threshold           | 6 / 5             | 3 / 4  |
| lines in the five rewired route files                   | 913               | 354 (one deleted) |
| longest handler among them                              | 260 lines (`POST /api/stock-items/bulk-merge`) | under 30 |
| unbounded-list baseline (repo)                          | 134               | 132 (grade/category lists now read in the service) |

`bulk-merge-parts.ts` threaded the request through `readBulkMergeRequest` and a `{ done, value }` sentinel before a
per-pair transaction; the grade, category and bulk-ops handlers held their reads, refusals, transactions and audit
rows inline. They moved to services with explicit inputs (`companyId`, ids or the validated body, a `StockItemActor`)
that return the response value or throw `StockItemServiceError` (an `HttpError` whose `body()` is `{ message }`):

| Route | Service |
| ----- | ------- |
| `GET/POST/PATCH/DELETE /api/stock-grades`, `/api/stock-categories` | `stockTaxonomy.ts`: `listStockTaxonomy`, `createStockTaxonomyEntry`, `updateStockTaxonomyEntry`, `deactivateStockTaxonomyEntry`, one implementation over `STOCK_GRADES` / `STOCK_CATEGORIES` |
| `POST /api/stock-items/bulk-delete`, `bulk-assign-category`, `bulk-rename` | `stockItemBulkWrites.ts`: `bulkDeleteStockItems`, `bulkAssignStockItemCategory`, `bulkRenameStockItems` (offline edit capture keeps its request source) |
| `POST /api/stock-items/bulk-merge` | `stockItemBulkMerge.ts`: `bulkMergeStockItems({ companyId, userId, pairs })` → `{ results }`, one transaction per pair, per-pair refusals reported in `results` as before |

Handlers call one service and answer through `routes/stock/stockItemServiceAnswers.ts` (`stockItemActor(req)`,
`answerStockItemRefusal(res, error)`); schemas, middleware, registration order and the catch-all answers (400 on
create, 500 elsewhere) are unchanged, so the route manifest is unchanged.

Tests: `tests/stock-item-services-db.test.ts` (new, real database, no mocks: taxonomy create/list/rename/
deactivate with audit rows and refusals, bulk delete/assign/rename refusals and outcomes, merge refusals and per-pair
skips, a successful merge that deactivates the duplicate, keeps its code as an alias and writes the merge log), plus the existing `stock-items-bulk-ops-coverage`, `stock-bulk-merge-coverage`,
`stock-items-list-rename-create`, `offline-stock-item-*`, `pc-sync-offline-stock-item-edits`,
`cross-company-row-id-write-scope`, `audit-in-transaction`, `route-manifest` and `priority-route-handler-sweep`.

Behaviour notes: no intended change in statuses or bodies.

Left in route files: `items.ts`, `registerStockItemBulkUpdateRoutes.ts`, `item-edits.ts`, `merge-logs.ts`,
`reconcile.ts`, the single-merge commit and unmerge routes still write to the database; `stockItemBulkMerge.ts` still
imports `repointMergedItemLinesTx` from `routes/stock/merge/repointDocumentLines.ts` (left in place so its raw-SQL
allowlist entries do not churn).
