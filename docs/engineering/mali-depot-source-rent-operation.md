# Depot 1 existing-payment conversion

This is an Owner-supervised ERP operation for one separately reviewed lease. It is not a general voucher editor and is excluded from connector/tool exposure: it changes the account on a posted source voucher and requires an authenticated Mali Owner, the browser preview and separate release and execution approvals. Connector compatibility review is still required before release; do not change its audit pin just to silence a drift check.

## Review prerequisites

- The active company is Mali and the company assignment is Owner, not a Developer bypass.
- Verify the specific Depot 1 SHOP contract, calendar-month coverage and no January opening invoice. Do not repurpose a generic depot contract.
- Identify the company's real old rent expense, prepaid asset, cash account and the exact source debit entry for each voucher. No account or contract is implicitly created by this operation.
- Supply the actual CFA settlement amount and the independently recorded same-day Mali ERP rate. The review verifies the rent-specific amount against the original header/entry narration and locks the matching rate record. It will not infer CFA from rent or infer a rate from USD. The saved USD voucher's identity rate is not evidence of its CFA settlement rate. The January 28 source payment can instead use an explicit owner attestation; a later rate is never substituted.
- Do not store the live batch payload or evidence in GitHub. Paste a private, reviewed batch into ERP → Rentals → Payments → Depot 1.
- Live apply is disabled unless the ERP operator explicitly enables the reviewed feature. Run the browser preview and obtain separate approval before using Apply. Do not proceed to another rental.

The JSON shape is `{ contractId, originalRentAccountId, prepaidAccountId, cashAccountId, reason, payments }`. Each payment contains `voucherId, entryId, rentUsd, cashCreditUsd, settlementCfa, historicalCfaPerUsd, fxEvidence, periods`; periods are three consecutive YYYY-MM dates. String amounts are decimals, not floats. Enter the full original voucher cash credit, not the rent portion.

For the specifically reviewed January source only, set `fxEvidenceType` to `OWNER_ATTESTATION` and provide the owner's settlement statement in `fxEvidence`. The default (including an omitted type) is `VOUCHER_NARRATION_AND_SAME_DAY_ERP_RATE`. An authenticated Mali Owner supplies the attestation; account identity is derived from the same membership check used for the conversion. The reviewed digest binds the owner, statement, reason, source voucher and source entry, settlement date, rate and amount. A successful future application adds the server-generated evidence recording timestamp to the same atomic audit event. Any matching January 30 rate is later corroboration only and is stored separately from the January 28 assertion. This operation never creates or edits an exchange-rate record.

## Guarantees

One serializable transaction rechecks the owner's company assignment, locks the contract and vouchers, compares the review digest, changes only the matched account on each original debit, records three monthly allocation splits per payment, and reconciles original headers and every other entry. One split is the unique source-entry anchor; all splits form one business payment group and store historical book cost. Recorded amounts update the existing Rentals month rows or insert missing rows. The original cash entries, numbers, dates, currency metadata and unrelated rows never change. No voucher is created or deleted. The legacy generic payment deletion route and database triggers protect the linked original voucher. A failed write rolls back all changes including audits.

## FX rounding

The actual CFA settlement, divided by the separately evidenced CFA per USD rate and rounded half-up to whole USD, must equal the original USD rent debit. At an exact half-dollar tie, that directional rounding rule still applies. The signed residual is original booked USD times the historical rate minus the evidenced CFA settlement. The amount and residual remain separate in the reviewed evidence and audit; the anchor payment stores the residual to 12 decimal places. It creates no accounting entry. The exact USD cents are allocated across months; the last month absorbs rounding from the preceding allocations.

## Monthly recognition and successful reversal

The canonical rental scheduler continues to honor the hold. Only the dedicated Owner-reviewed recognition operation can recognize these allocations, in USD at the original allocated book cost, on each completed calendar month's last day. The historical CFA amount and rate remain tied to the source and the journal audit. The engine uses a stable source identity per allocation and the month points to its one recognition journal. The prepaid remainder is the sum of the still-unrecognized allocations.

The dedicated successful-conversion undo locks the four payment groups and original vouchers, checks the original voucher digests, reverses existing recognition journals on their original dates through the central journal lifecycle, marks the 12 splits VOID with source links intact, and restores each original rent debit account. Pristine pre-existing months are reset; conversion-created months retain a zero-paid held record for audit. Posted cash and all unrelated voucher lines remain unchanged. A duplicate reversal, source/recognition drift, downstream payment or closed period refuses the whole transaction. No recognition/reversal is enabled in production by this branch.

The review endpoints end in `/recognize/preview` or `/reverse/preview` and take `{ contractId, expenseAccountId, through, reason }`. Apply uses the respective `/apply` endpoint with the reviewed batch, its exact approval digest and an explicit confirmation. `through` selects completed periods to recognize; undo reverses the whole reviewed source batch, including all of its recognized periods. No status is changed by a preview.

## Verification

Run the allocation suite and the PostgreSQL integration test against a fresh migrated database named `erp_depot1_test` on loopback. The disposable fixture supplies an explicit January owner attestation and a separately dated later rate, with no January 28 exchange-rate row. Test fixtures are artificial and do not certify production records, posting provenance, accounting-period openness or historical FX evidence.

## Legacy voucher provenance

Supply `provenanceType: "LEGACY_VOUCHER_ADOPTION"` for an explicitly reviewed original without a canonical posting request. This option is restricted to the four reviewed Mali Depot 1 payment identities, with expected dates, USD rent debits, original module values and database origin markers. It is not a general fallback. The oldest ERP-tagged vouchers must carry the immutable pre-guard history marker. A voucher without the ERP tag must additionally match an existing Payment creation audit by company, voucher ID/number, date and total. A matching canonical posting request makes the adoption route ineligible. A missing or conflicting source proof, a source-document link, a non-standalone voucher or a changed approval digest refuses the transaction.

The preview exposes the provenance class. Any future approved conversion records the original source voucher/entry, owner, reason, original module, history/engine markers and matching creation audit IDs in the atomic audit event. It never creates a posting request, changes a source tag or takes any other source document's place. The canonical route retains its original verified-manual-posting and linked-record checks.

## Reporting cutoff and production setup

Use the company's business date as the recognition cutoff. Recognition includes only completed calendar months. An open December period stays prepaid as of December 17; do not post it early or prorate this historical month-end workflow. Confirm the dedicated SHOP contract and prepaid asset against the account directory before release. Do not create an unheld active backdated contract through ordinary setup: that can create due periods that the scheduled posting worker processes. Confirm the ledger leaf for historical rental expense recognition separately, and never substitute a group account.

The PostgreSQL rehearsal uses 48 synthetic voucher entries across the four sources, a dedicated test unit and contract, and a test prepaid asset. It verifies preview, authorization, recognition through December 17, refusal when real posting provenance already exists, preservation of all source lines except the reviewed expense account, subsequent audited reversal, and atomic rollback on failure.

## Saving a non-posting draft

After an approved release, a Mali Owner can use ERP → Rentals → Payments → Depot 1 → **Save review draft**. Enter the approved lease-party display name and the reviewed unit, prepaid asset and rental expense IDs. GET and POST `/api/erp/rental/admin/mali-depot-1-contract-draft` are Owner-only, validate the vacant dedicated unit and the two ledger accounts, and serve private responses without caching. The exact repeated save is idempotent; conflicting replacement is refused.

The draft resides in its own company-scoped table, never in the active contracts table. It has fixed CFA 750,000 calendar-month rent, a January 28, 2026 start, and a zero January opening. The database accepts only DRAFT status; this feature intentionally has no activate, convert, schedule or post action. It cannot create a period, guarantee, receivable, payment or accounting voucher. A separate activation design and explicit release/owner approval are required to start a lease. Do not store a real lease-party name or a live draft payload in this repository.
