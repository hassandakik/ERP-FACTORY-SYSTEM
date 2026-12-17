# Depot 1 existing-payment conversion

This is an Owner-supervised ERP operation for one separately reviewed lease. It is not a general voucher editor and is excluded from connector/tool exposure: it changes the account on a posted source voucher and requires an authenticated Mali Owner, the browser preview and separate release and execution approvals. Connector compatibility review is still required before release; do not change its audit pin just to silence a drift check.

## Review prerequisites

- The active company is Mali and the company assignment is Owner, not a Developer bypass.
- Verify the specific Depot 1 SHOP contract, calendar-month coverage and no January opening invoice. Do not repurpose a generic depot contract.
- Identify the company's real old rent expense, prepaid asset, cash account and the exact source debit entry for each voucher. No account or contract is implicitly created by this operation.
- Supply the actual CFA settlement amount and the independently recorded same-day Mali ERP rate. The review verifies the rent-specific amount against the original header/entry narration and locks the matching rate record. It will not infer CFA from rent or infer a rate from USD. The saved USD voucher's identity rate is not evidence of its CFA settlement rate. January remains blocked without verified original evidence; a later rate is never substituted.
- Do not store the live batch payload or evidence in GitHub. Paste a private, reviewed batch into ERP → Rentals → Payments → Depot 1.
- Live apply is disabled unless the ERP operator explicitly enables the reviewed feature. Run the browser preview and obtain separate approval before using Apply. Do not proceed to another rental.

The JSON shape is `{ contractId, originalRentAccountId, prepaidAccountId, cashAccountId, reason, payments }`. Each payment contains `voucherId, entryId, rentUsd, cashCreditUsd, settlementCfa, historicalCfaPerUsd, fxEvidence, periods`; periods are three consecutive YYYY-MM dates. String amounts are decimals, not floats. Enter the full original voucher cash credit, not the rent portion.

## Guarantees

One serializable transaction rechecks the owner's company assignment, locks the contract and vouchers, compares the review digest, changes only the matched account on each original debit, records three monthly allocation splits per payment, and reconciles original headers and every other entry. One split is the unique source-entry anchor; all splits form one business payment group and store historical book cost. Recorded amounts update the existing Rentals month rows or insert missing rows. The original cash entries, numbers, dates, currency metadata and unrelated rows never change. No voucher is created or deleted. The legacy generic payment deletion route and database triggers protect the linked original voucher. A failed write rolls back all changes including audits.

## FX rounding

The actual CFA settlement, divided by the same-day quoted CFA per USD rate and rounded half-up to whole USD, must equal the original USD rent debit. At an exact half-dollar tie, that directional rounding rule still applies. The signed residual is original booked USD times the historical rate minus the evidenced CFA settlement. The amount and residual remain separate in the reviewed evidence and audit; the anchor payment stores the residual to 12 decimal places. It creates no accounting entry. The exact USD cents are allocated across months; the last month absorbs rounding from the preceding allocations.

## Monthly recognition and successful reversal

The canonical rental scheduler continues to honor the hold. Only the dedicated Owner-reviewed recognition operation can recognize these allocations, in USD at the original allocated book cost, on each completed calendar month's last day. The historical CFA amount and rate remain tied to the source and the journal audit. The engine uses a stable source identity per allocation and the month points to its one recognition journal. The prepaid remainder is the sum of the still-unrecognized allocations.

The dedicated successful-conversion undo locks the four payment groups and original vouchers, checks the original voucher digests, reverses existing recognition journals on their original dates through the central journal lifecycle, marks the 12 splits VOID with source links intact, and restores each original rent debit account. Pristine pre-existing months are reset; conversion-created months retain a zero-paid held record for audit. Posted cash and all unrelated voucher lines remain unchanged. A duplicate reversal, source/recognition drift, downstream payment or closed period refuses the whole transaction. No recognition/reversal is enabled in production by this branch.

The review endpoints end in `/recognize/preview` or `/reverse/preview` and take `{ contractId, expenseAccountId, through, reason }`. Apply uses the respective `/apply` endpoint with the reviewed batch, its exact approval digest and an explicit confirmation. `through` selects completed periods to recognize; undo reverses the whole reviewed source batch, including all of its recognized periods. No status is changed by a preview.

## Verification

Run the allocation suite and the PostgreSQL integration test against a fresh migrated database named `erp_depot1_test` on loopback. The January rate used by the disposable fixture is synthetic, not live evidence. Test fixtures are artificial and do not certify production records, posting provenance, accounting-period openness or historical FX evidence.
