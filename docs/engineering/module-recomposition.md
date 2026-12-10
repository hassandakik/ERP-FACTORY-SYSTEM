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
| lines                     | 11,338                          | 9,783                                               |
| largest hook return       | 154 (`usePayrollState`)         | 41 (`useAdvancesTabState`, untouched)<sup>1</sup>   |
| cross-file props          | 550                             | 252                                                 |
| largest element           | 56 (`<BulkDialogs>` in PayrollView) | 18 (`<BonusDialogTabsContent>`)                 |
| largest Props interface   | 56 (`BulkDialogsProps`)         | 36 (`BonusDialogProps`, one dialog's own fields)    |
| pass-through model layers | 4 (State → StateAndForms → BaseModel → Model) | 0                                     |
| `useState` in one hook    | 77                              | 17 (`useEmployeeBonusDialog`)                        |

<sup>1</sup> Among the hooks written in this step the largest return is the bonus dialog's 35-field
`dialogProps`; the feature hooks return `{ tabProps, dialogs }`.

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
