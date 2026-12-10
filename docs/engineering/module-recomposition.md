# Module recomposition (audit items 4.1 / 4.2)

Source: `artifacts/engineering/system-audit-20261209/audit-architecture.md`.
Numbers come from `node scripts/measure-module-shape.mjs [--ref <commit>] <paths>`:

- **files / lines**: non-test `.ts`/`.tsx` files in the module.
- **largest hook return**: the biggest object literal a `use*()` hook returns, including nested literals.
- **cross-file props**: total JSX attributes on elements whose component is imported from another file of
  the same module (a spread counts as 1); **largest element** is the most on one element.
- **largest Props interface**: the most members in one `*Props` interface.

## Payroll (client)

Paths: `client/src/pages/Payroll.tsx`, `client/src/pages/payroll/**`, `client/src/lib/api/payrollReads.ts`.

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

Paths: `server/routes/factory/employee-pos/pos-financial/**` (factory POS sale), `server/routes/registerPosImportRoutes.ts`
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

Left: the Golden Coast POS sale (`server/routes/sp/postGoldenCoastPosSale.ts`, `spGoldenCoastPosSaleRoutes.ts`)
still uses the sentinel; Retail POS routes (`server/routes/pos/retail*`, `registerRetail*`), POS container
tracking, intercompany POS config and the transfer destination approval still write from route files; the
factory production-position and worker-category routes in `pos-financial/` are not POS sales and were not moved.
`factoryPosSaleAmounts.ts` still imports `routes/helpers/companyOwnership`.
