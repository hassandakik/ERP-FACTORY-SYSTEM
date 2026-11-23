# Phase 4 — Shared business workflow unification

Date: 2026-11-23  
Integration branch: `feature/unification-phase1-security-parity-20261123`  
Status: **Partial implementation — integration and release certification OPEN**.

This phase covers customers, suppliers, staff/worker identities, payroll references, approval/exception policy and company settings shared between ERP, Factory, POS, Retail, Properties and offline replay. It does **not** authorize changes to accounting policy, posting, existing ledgers, historical balances, payroll or inventory.

## Source evidence and current state

| Workflow | Verified source | Parity observation | Gate |
|---|---|---|---|
| ERP customer master | `server/routes/customers/customerService.ts` | Shared create/update/delete transaction services and audit. Live and PC replay already converge. | Verify company ownership and ledger link in both routes and direct service calls |
| Retail POS customers | `server/routes/pos/retailCustomerRoutes.ts` | Creates customers using canonical customer service; customer balance uses existing ERP ledger. | Verify role-specific retail POS permission boundaries and customer histories |
| Factory customers | `server/routes/factory/customers-core/crud.ts` | Separate direct DB insert/update/delete/restore; create does not automatically use canonical creation service and ledger linking. | **Blocked:** before migration, compare voucher/ledger side effects, deleted/restored behavior, company scope, audit/offline capture and exact response shape in disposable DB |
| Supplier master | `server/routes/suppliers/supplierService.ts` | Shared live and PC replay create/update/delete, with company-scoped supplier storage. Parent supplier lookup is explicitly opt-in and report listings include historical cross-company posted payables. | Verify code uniqueness and group ownership, parent inheritance and old payable behavior |
| Factory Workers & ERP Employees | `docs/ui-unification/plan.md` and Factory Workers hubs | Intentional separate pages but aligned affordances; no universal employee identity or payroll replacement approved. | Trace references, access and payroll/attendance behavior before any shared writer |
| Approval and exceptions | `docs/security/program-8b-approval-exception-workflows.md` | **No universal approval engine**. Existing approvals distributed by workflow; adding one would change approval semantics. | Preserve seven control classes, actor/company/scope, transaction and audit evidence |
| Company settings | `shared/accessControlV2.ts`, `server/services/security/activeCompanyPermissionContext.ts`, Factory and Retail settings | Settings have company-type-specific authorities and access. | Matrix all settings writers and frozen role-specific preferences; do not conflate UI visibility with backend authorization |

## Concrete Phase 4 hardening committed

1. `updateCustomerTx` now verifies that a requested non-null linked ledger account belongs to the customer company **inside the same transaction**, so callers of the shared service cannot bypass the live HTTP wrapper.
2. `updateSupplierTx` now verifies supplier code uniqueness within the company and ownership of a non-null stock group **inside the same transaction**. The existing route-level checks remain; recorded finance and supplier balance logic is untouched.
3. Added source-contract regression tests for both guards, shared Retail/live/offline entry points and the documented Factory direct-writer exception.

## Remaining required steps before Phase 4 DONE

1. Create a disposable two-company fixture and establish before/after snapshots for Factory customer create/edit/delete/restore versus the canonical customer service. Cover account creation, old opening balance, historical posting locks, audit events and offline outbox; only then converge the Factory route without altering any existing postings.
2. Test supplier code/group guard with real transactions, wrong-company IDs, races and posted historical activity; retain explicit parent-supplier inheritance for allowed workflows.
3. Trace POS/Retail customer edits and balances, Factory customer ledger/memo distinctions and consistent API errors without cross-company disclosure.
4. Trace employee/worker records in payroll, attendance, shift approvals and accounting references; prove any shared identity or selector preserves historical employee IDs and financial totals.
5. Audit each approval mechanism (WhatsApp STO, retail overrides, period closes, salary/bonus, stock and cost repairs) against the seven control classes. No generic approval implementation absent owner approval.
6. Inventory all company settings and read/write permissions, prove company isolation and role-specific visibility in real browser/API tests.
7. Run TypeScript, lint/format, static/DB Vitest, E2E, security and relevant render build workflow on the exact branch SHA. Record failures, repair and rerun. User approval required before main merge or Render deploy.

## Safety and sign-off

No database or financial behavior changes, historical mutation or production data touch is part of this phase. Source-only tests are not proof of actual authorization or financial parity. Phase 4 is NOT complete until the above checks are evidenced and the final exact SHA is green.
