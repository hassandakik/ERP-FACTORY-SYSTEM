# Depot 1 existing-payment conversion

This is an Owner-supervised ERP operation for one separately reviewed lease. It is not a general voucher editor and is excluded from connector/tool exposure: it changes the account on a posted source voucher and requires an authenticated Mali Owner, the browser preview and separate release and execution approvals. Connector compatibility review is still required before release; do not change its audit pin just to silence a drift check.

## Review prerequisites

- The active company is Mali and the company assignment is Owner, not a Developer bypass.
- Verify the specific Depot 1 SHOP contract, calendar-month coverage and no January opening invoice. Do not repurpose a generic depot contract.
- Identify the company's real old rent expense, prepaid asset, cash account and the exact source debit entry for each voucher. No account or contract is implicitly created by this operation.
- Supply the contemporaneous settlement evidence reference and actual CFA-per-USD rate for each payment. The saved USD voucher's identity rate is not evidence of its CFA settlement rate. Refuse missing evidence, mismatched rates, unverified posting origins, closed periods or unrelated linked source documents rather than force a result.
- Do not store the live batch payload or evidence in GitHub. Paste a private, reviewed batch into ERP → Rentals → Payments → Depot 1.
- Live apply is disabled unless the ERP operator explicitly enables the reviewed feature. Run the browser preview and obtain separate approval before using Apply. Do not proceed to another rental.

The JSON shape is `{ contractId, originalRentAccountId, prepaidAccountId, cashAccountId, reason, payments }`. Each payment contains `voucherId, entryId, rentUsd, cashCreditUsd, historicalCfaPerUsd, fxEvidence, periods`; periods are three consecutive YYYY-MM dates. String amounts are decimals, not floats. Enter the full original voucher cash credit, not the rent portion.

## Guarantees

One serializable transaction rechecks the owner's company assignment, locks the contract and vouchers, compares the review digest, changes only the matched account on each original debit, records three monthly allocation splits per payment, and reconciles original headers and every other entry. One split is the unique source-entry anchor; all splits form one business payment group and store historical book cost. Recorded amounts update the existing Rentals month rows or insert missing rows. The original cash entries, numbers, dates, currency metadata and unrelated rows never change. No voucher is created or deleted. The legacy generic payment deletion route and database triggers protect the linked original voucher. A failed write rolls back all changes including audits.

Monthly expense recognition is held for separate, historical-book-cost review. Do not release these months through the generic recognition scheduler or assume the prepaid asset has already been consumed. A separately reviewed compensating/correction operation would be required to undo a successfully committed conversion; this change only guarantees rollback on failed execution.

## Verification

Run the allocation suite and the PostgreSQL integration test against a fresh migrated database named `erp_depot1_test` on loopback. Test fixtures are artificial and do not certify production records, posting provenance, accounting-period openness or historical FX evidence.
