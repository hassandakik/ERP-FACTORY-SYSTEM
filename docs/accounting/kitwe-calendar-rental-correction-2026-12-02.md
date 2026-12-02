# Zambia Kitwe calendar-month rental correction (reviewed candidate)

## Confirmed terms
Company 19, ERP, active contracts 52 (unit 80 Kitwe House, ZMW) and 53 (unit 81 Kitwe Shop, USD). Occupancy date stays 2026-11-15. November is exactly one half of the agreed monthly rent; December and later periods start on the first of the calendar month. This is a contract-specific policy, not a change to other anniversary-billed leases.

| Contract | November expected/paid | December expected/paid | Total cash paid | Next billing after Dec 2 |
|---|---:|---:|---:|---|
| 52 | ZMW 6,500 | ZMW 13,000 | ZMW 19,500 | 2027-01-01 |
| 53 | USD 1,050 | USD 2,100 | USD 3,150 | 2027-01-01 |

Both due and prepaid amounts must be zero on December 2. Do not change cash payment dates, cash account, native amounts, recorded FX rate, or occupancy dates.

## Live preflight evidence (read only)
- Contract 52: ledger 932361 Nov expected/paid 13000/13000 with recognition voucher 18965; ledger 932364 Dec expected/paid 0/6500 with prepaid flag; payment splits 543 (13000) and 544 (6500), cash voucher 18964 dated 2026-12-02, historical rate 21.5 ZMW/USD.
- Contract 53: ledger 932362 Nov expected/paid 2100/2100 with recognition voucher 18967; ledger 932366 Dec expected/paid 0/1050 with prepaid flag; payment splits 545 (2100) and 546 (1050), cash voucher 18966 dated 2026-12-02, USD rate 1.
- Ledger accounts: 4334 KITWE CASH; 4590 Advance Rent Paid; 4591 Prepaid Rent; 4592 Rent Expense - ERP Shops.
- Cash payment vouchers remain the authoritative cash evidence. Currently recognition vouchers consume only the original November-sized advance; the December half remains in Prepaid Rent.
- No live write was performed.

## Mandatory coordinated activation (not approved for unattended execution)

The policy is disabled by default. Code may be merged in this inert state; do not set `KITWE_CALENDAR_RENT_20261202_RECONCILED=true` until the repair and all release checks below are completed. Merging does not correct the live Kitwe balances.
1. Verify exact company, contract, unit, currency, dates, all four monthly rows, original payment groups, source journal requests, live voucher entries, and no new payment, reversal, accrual or fiscal closure since this preflight. Use the tenant-scoped application transaction and original voucher correction/posting engine. If any evidence drifts, stop and rederive.
2. Correct the November expected and paid amounts to 6500 ZMW and 1050 USD. Correct December expected and paid to 13000 ZMW and 2100 USD. Correct payment allocations to those same exact native amounts; preserve total cash, original payment group identity, historical rate and payment dates. Never merely clear the credit or modify the cached amounts without correcting the source allocations.
3. Reconcile advance/prepaid classifications and recognition journals to the corrected period allocations. Recognize the remaining ZMW 6500 and USD 1050 of rent, using original booked rates and balanced native/base entries. Ensure November expense reflects the half period and December expense reflects the full period; use the approved historical correction workflow if period dates need restatement. Review rounding and fiscal closures. Do not combine ZMW and USD native amounts in a single accrual calculation.
4. Verify source journal linkage, idempotency, reversal/deletion paths, audit events, unchanged cash balances and no duplicate journals. Run due accrual twice to prove replay is harmless; confirm the next billing is Jan 1 in overview and detail, both outstanding and prepaid credit are zero, and non-Kitwe leases are unchanged.
5. Run type checks, billing-period tests, integration tests for payment allocation and posting, native-currency reporting and historical reports. Coordinate activation with the authorized historical repair. A code-only merge is not sufficient and must not be represented as a completed production correction.

The candidate includes the confirmed billing-date/first-period policy and regression test designs. The historical write transaction still needs implementation/verification in an authorized writable environment; the available Render connector is read-only.

## Guarded replay runner (candidate, not executed)
The executable candidate is `scripts/repair-kitwe-calendar-rent-20261202.ts`. It defaults to read-only preflight, requires `--apply --confirm=KITWE_52_53`, checks exact known production identities and source journal lines, uses audited retirement and the normal rental posting engine in one transaction for both contracts, keeps payment IDs/group/date/rate/cash totals, and verifies the replacement before commit. The policy gate is enabled only inside the apply process; service activation remains a separate step after independent database verification.

The replay follows the existing ERP payment-date recognition policy: the corrected November/December allocation is visible in rental statements, but expense recognition is dated December 2, the original payment date. It does not restate November financial statements or introduce an unapproved historical FX policy. The November 15 recorded ZMW rate was different from the December 2 payment rate; any month-dated financial restatement requires separate reviewed FX treatment. Do not represent this runner as completed or tested until verified in an authorized environment.

## Qualified release sequence

1. Deploy the reviewed source with the calendar flag still disabled; this release itself does not write the historical repair.
2. In the HMD SYSTEM maintenance shell, run `node --import tsx scripts/repair-kitwe-calendar-rent-20261202.ts` first. Use the service connection already configured; never export, paste, or log database credentials.
3. If both exact original source groups pass preflight, run the same command with `--apply --confirm=KITWE_52_53`. Both groups commit together or not at all. A repeat recognizes already-repaired evidence without replacing the vouchers again.
4. Run `--verify` before enabling the feature flag. It checks retired/current identities and exact native and base amounts, plus November 15, December 1 and January 1 billing dates. Independently read back both groups from the database. Activate only after both checks pass.
5. After the feature flag is live, run `--prove-accrual` twice and then `--verify`. The proof uses the real tenant accrual passes separately for contracts 52 and 53, not the misleading company-wide contract wrapper. Do not use it for other dates or companies.

The two target contracts are isolated from the legacy mixed-currency accrual batch when activated. Future scheduled accrual uses the recorded rate for the ZMW month; recognition of prepaid ZMW uses the rate carried by the associated posted payments and refuses ambiguous booked rates rather than guessing. The ZMW rental net balance is converted before being added to USD. The corrective journals keep the original December 2 recognition date under current ERP policy. The rental statements, not the journal header date, show the revised November/December split.
