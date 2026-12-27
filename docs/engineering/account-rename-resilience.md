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
| Rental income and expense | `server/routes/rental/shared/ledger.ts`, `server/services/balance-repair/_helpers.ts` | Introduce company/module-specific account-role bindings. A shared creation prefix does not uniquely identify separate shop/warehouse expense or income accounts. |
| Payroll | `server/routes/payroll/core/_helpers.ts`, `server/services/payroll/_payrollAccountingHelper.ts`, advance repayment, worker statistics and advance posting routes | Bind payroll payable, advances, salary groups and adjustment accounts by company-specific role IDs. Reconcile legacy numeric-code accounts before changing posting behavior. |
| Insurance | `server/routes/factory/insurance/factoryInsuranceRoutesHelpers.ts`, `registerInsuranceImportApplyRoutes.ts` | Persist stable policy/expense account bindings; verify historic import and deletion selections. |
| Legacy prepaid repair | `server/services/rental/deriveLegacyPrepaidPlanBody.ts` and scripts | Resolve explicit account IDs from validated repair provenance or durable role bindings before running repairs. |

The source search is targeted and does not certify whole-system rename resilience. Do not replace all name predicates with prefix matching: duplicate or multi-purpose prefixes can redirect real accounting entries. Audit each posting/reversal/report and verify cross-company isolation, renamed controls, decoy same-name accounts, duplicate role refusal and unchanged historical balances. Names used only for display, user-driven search or uniqueness checks remain valid.

Company-name-generated intercompany receivable labels and unaudited historical aliases remain a separate binding migration; this patch does not infer a counterparty from similar text.

## Connector compatibility

The patch changes the existing Properties payment list's result contents using its existing receiptKind/readOnly fields and preserves request shape, route, permission and write operations. It adds no connector operation or permission, and no connector tool is enabled.


## Follow-up release 3.25.4

Legacy PO posting and repair now share a counterparty-ID resolver. New accounts have PO-IC-AR/AP codes containing the company ID. Existing accounts are identified by exact legacy code/name audit, or the original parent journal and child-linked posting identity. Company edits now audit old names and codes atomically. The resolver refuses unrelated companies and ambiguous historical evidence rather than posting to a guessed ledger. Properties' enrolled trading routes retain their existing protected controls.

The Accounts and Analytics projections carry the audited classification name; the visible name stays editable. Sales-return resolution prioritizes its protected code, the verified HADI rent payable uses its ID, and Kinshasa's scope follows verified company ID 8. Company reset preserves renamed intercompany credit accounts. Golden Coast cash matching uses company-scoped name history; new settlement digests depend on account IDs and can validate old digests with audited names.

There is no safe universal automatic reconstruction for unaudited renames with no stable ID, protected code, or posted provenance. Such cases still require an explicit mapping; fuzzy historical labels and user-entered names are not authoritative. No historic vouchers or balances are rewritten and no production records are changed by the release. The Accounts API adds only optional classification metadata for ledger rows; existing route permission, operation and write shapes are unchanged. No connector operation or permission is enabled.

The Mali original-rent scheduler's four contract/unit/expense mappings are now immutable IDs. Its unchanged ten-source SHA256 guard was confirmed against the read-only live query, including the reviewed original snapshot labels. No cash, source voucher, entry, dates, amounts or scheduled allocation changed.

## Follow-up release 3.26.1

Read-only production audit across all 11 active companies, 2026-12-21: 20 reviewed role bindings and 384 unique Factory salary/bonus child ledgers for 194 workers. The Factory child ledger mapping was established from exact unique worker names in the company and matching salary/bonus group IDs; 193 matching child ledgers also had existing PAYROLL-GEN provenance. IDs, code, type, company and group are checked; no existing row or code is rewritten. Future Factory expense children receive worker-ID codes. Unreviewed legacy children can still use unique exact name/audit evidence in the correct group; ambiguous matches are refused instead of assigning another worker's expense account.

Company 13 has two different TENANT-DEP ledgers: #861 (four credit receipts, $25,100, including #16841) and #4935 (two debit deposits, $2,800, vouchers #23700 and #23701). The verified collection role is #861. Applying/refunding the latter outgoing deposits through landlord receipt accounting is refused while those original vouchers remain live. This does not reclassify the original postings. Company 1's reviewed surviving shop expense is #1007, not archived #881. Company 8's protected salary expense is #485, not group #3309. Company 12's historical insurance expense is #1363, not unrelated Loans #3160.

The mapping is reviewed for the current dataset; untouched and unlinked historical records cannot be reconstructed by names alone. An unaudited worker rename outside the verified map or new stable code may require explicit mapping. Existing API request/response contracts, permissions and connector operations are unchanged. No production voucher, worker, ledger, or account balance is modified by this patch.

Run focused offline tests with `node --test scripts/verify-historical-ledger-bindings.mjs` (Node 24). Full application end-to-end tests require an isolated application database and dependencies.
