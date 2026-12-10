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
