# Account rename resilience

Display names are editable. Financial posting and reporting must identify an account by company-scoped ledger ID, protected code, or an explicit configured account role. Existing audit descriptions remain historical evidence.

## This repair

- Properties payment history accepts genuine voucher-backed guarantee receipts in both normal and warehouse views. It retains company, module, contract, voucher type, posted ledger legs and deduplication checks. A protected TENANT-DEP code identifies the liability even after a rename. The receipt is read-only and does not create a payment or voucher.
- Rental single-purpose control account resolution prefers protected code over a reused display name, including tenant deposits and security deposits paid. The existing refusal for ambiguous or invalid controls remains.
- Legacy guarantee release markers remain recognized for deletion, repair and rent classification. The Properties payment history presents them as Guarantee Received without changing historical ledger entries.
- Existing Properties historical cash and guarantee reporting already uses verified account IDs or protected code. The company display name is also irrelevant.

Read-only production verification on 2026-12-21: company 13, account 861 (code TENANT-DEP-1776558450976) had four live credits totaling USD 25,100. The proposed receipt projection returns voucher 16841 (contract 43, USD 1,400) once. Together with the existing three payment rows, the projected guarantee history totals USD 25,100. No database change was made.

## Extended repair

- Company-scoped legacy role resolution uses the ledger ID from the audited name change; duplicate role matches fail safely. System account registry uses protected codes first.
- Rental, payroll advance and repayment, payroll posting, insurance purchase-order import, and legacy prepaid repair resolve known accounting role names through this shared helper.
- Generic and factory Net Position and Accounts list preserve original audited classification names while displaying current names. Company 12's specific payroll receivable exclusion uses verified ledger ID 4175.
- Historical data is unchanged. No database migration is required. An unaudited rename cannot be inferred safely; ambiguous historical aliases require an explicit account binding. The oldest audited name is used only for legacy classification.

## Further hardening identified by source search

| Area | Name dependency | Safe next change |
| --- | --- | --- |
| Rental income and expense | `server/routes/rental/shared/ledger.ts`, `server/routes/balance-repair/_helpers.ts` | Introduce company/module-specific account-role bindings. A shared creation prefix does not uniquely identify separate shop/warehouse expense or income accounts. |
| Payroll | `server/routes/payroll/core/_helpers.ts`, `server/routes/payroll/_payrollAccountingHelper.ts`, advance repayment, worker statistics and advance posting routes | Bind payroll payable, advances, salary groups and adjustment accounts by company-specific role IDs. Reconcile legacy numeric-code accounts before changing posting behavior. |
| Insurance | `server/routes/factory/insurance/factoryInsuranceRoutesHelpers.ts`, `registerInsuranceImportApplyRoutes.ts` | Persist stable policy/expense account bindings; verify historic import and deletion selections. |
| Legacy prepaid repair | `server/services/rental/deriveLegacyPrepaidPlanBody.ts` and scripts | Resolve explicit account IDs from validated repair provenance or durable role bindings before running repairs. |

The source search is targeted and does not certify whole-system rename resilience. Do not replace all name predicates with prefix matching: duplicate or multi-purpose prefixes can redirect real accounting entries. Audit each posting/reversal/report and verify cross-company isolation, renamed controls, decoy same-name accounts, duplicate role refusal and unchanged historical balances. Names used only for display, user-driven search or uniqueness checks remain valid.

Company-name-generated intercompany receivable labels and unaudited historical aliases remain a separate binding migration; this patch does not infer a counterparty from similar text.

## Connector compatibility

The patch changes the existing Properties payment list's result contents using its existing receiptKind/readOnly fields and preserves request shape, route, permission and write operations. It adds no connector operation or permission, and no connector tool is enabled.
