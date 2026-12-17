# Mali Rentals Historical Accounting — Phase 1 Baseline Audit

Date: 2026-12-17
Repository: hassandakik/ERP-FACTORY-SYSTEM
Branch: feature/mali-rentals-historical-accounting
Base branch: main
Base commit: be44a6e4e3f9b7cc89cdb05d9b755d83791822dc
Company: MALI (company_id=9)
Environment inspected: Render primary PostgreSQL instance dpg-d75mfh0ule4c73ctksfg-a
Inspection mode: read-only SQL only. No production data was modified.

## 1. Scope and safety

Phase 1 inventories the existing rental-related accounts, original payment vouchers, cash counterpart entries, existing Rentals records, and relevant schema behavior.

The intended conversion remains:
- Reclassify the rent debit line in each original voucher from rent expense to Prepaid Rent.
- Preserve original voucher identity, date, total, cash/bank credit, and unrelated lines.
- Link the original voucher entry to Rentals without creating replacement payment vouchers.
- Recognize rental expense monthly through the existing rental accrual mechanism.
- Keep Zakaria's refundable guarantee separate from rent expense.
- Reconstruct historical monthly expense recognition from December 2025.
- Do not alter production during this branch's development/testing.

## 2. Repository baseline

- Default branch: main
- Main HEAD at audit start: be44a6e4e3f9b7cc89cdb05d9b755d83791822dc
- Branch created: feature/mali-rentals-historical-accounting
- Branch was created from main at the above commit.
- No production merge or deployment was performed.

Relevant existing implementation discovered:
- Rental schema: shared/schema/properties.ts
- Monthly ledger table: property_monthly_ledger
- Rental payment table: property_payments
- Contract table: property_contracts
- Unit table: property_units
- Existing monthly accrual posting uses the central ERP voucher posting engine in server/routes/rental/shared/accrual-posting.ts.
- Existing reconciliation: server/services/rental/rentalReconciliationService.ts
- Existing legacy prepaid planning logic: server/services/rental/deriveLegacyPrepaidPlanBody.ts
- Existing manual voucher correction guard: server/services/accounting/manualVoucherValidation.ts

Important architectural finding:
The current legacy prepaid plan logic creates separate reclassification/recognition vouchers (LEGACY-PREPAID-RECLASS-* and LEGACY-PREPAID-REC-*). That behavior does not satisfy this project's requirement to replace the rent debit line inside the original payment voucher and avoid migration payment vouchers. Phase 2/3 must design a source-specific original-voucher correction path rather than reusing that workflow unchanged.

The generic manual voucher correction service explicitly refuses vouchers with linked rental/source records and restricts control accounts. The target vouchers are multi-line Payment vouchers, so the implementation must use a dedicated, audited rental-source correction workflow; it must not bypass the guard or use a generic GL-only edit.

## 3. Mali company and Rentals baseline

Company record:
- Company ID: 9
- Name: MALI
- Currency/base currency: USD
- Display currency: CFA
- Default rental billing policy: ANNIVERSARY

Current ERP Rentals records for company 9:
- Units: 2
- Contracts: 0
- Monthly ledger rows: 0
- Rental payment rows: 0
- Active rental expense links: 0

Existing units returned by the read-only audit:
- MALI #1 (module ERP)
- MALI DEPOT (module ERP)

No current Mali ERP rental contracts or payment allocations exist. Existing unit IDs/attributes must be fetched again in Phase 2 before attaching contracts; do not infer which of the two units corresponds to a specific named rental without a verified mapping.

## 4. Existing rent account baseline

Account balances below are the net debit movement in live, non-optional vouchers at audit time. Opening balances are zero.

| Account ID | Account | Account type | Debit balance | Voucher lines |
|---:|---|---|---:|---:|
| 473 | Rent Depot | Indirect Expense | 15,404.00 USD | 4 |
| 466 | Rent Shop | Indirect Expense | 12,910.98 USD | 4 |
| 4814 | Rent Depot 2 | Indirect Expense | 4,959.00 USD | 1 |
| 4907 | Rent Zakaria House | Expense | 505.71 USD | 1 |
| 465 | Rent House | Indirect Expense | 0.00 USD | 0 |
| 3890 | Rent Expense | Indirect Expense | 0.00 USD | 0 |

Total targeted rent debits: 33,779.69 USD across 10 rent debit lines.

Zakaria guarantee:
- Account ID: 4908
- Account name: Guarantee Zakaria House
- Existing account type: Loans
- Existing debit: 1,011.42 USD
- Voucher lines: 1
- This amount corresponds to 620,000 CFA and must remain separate from rent expense. Account classification requires review in Phase 2; do not change it in Phase 1.

## 5. Original voucher inventory

All nine original vouchers below are live, non-optional Payment vouchers. Each was balanced in the baseline query (sum of debit minus credit = 0). The Mali Cash credit shown is the full cash counterpart across the voucher, not just the rent component.

| Voucher ID | Voucher number | Voucher date | Total | Entry lines | Mali Cash credit | Target rent debit |
|---:|---|---|---:|---:|---:|---:|
| 3095 | PAYMENT-1769767729303 | 2026-01-28 | 20,642.29 | 30 | 20,642.29 | 9,210.00 |
| 6705 | PAYMENT-1777394181466 | 2026-04-28 | 4,034.99 | 4 | 4,034.99 | 4,018.00 |
| 8531 | PAYMENT-1780328657204 | 2026-06-01 | 19,945.00 | 10 | 19,945.00 | 2,693.00 |
| 11429 | PAYMENT-1785254609035 | 2026-07-28 | 3,770.00 | 4 | 3,770.00 | 3,763.00 |
| 13371 | PAYMENT-1788415788454 | 2026-09-02 | 2,618.00 | 8 | 2,618.00 | 2,508.00 |
| 16953 | PV-9-2026-000013 | 2026-10-31 | 20,105.17 | 10 | 20,105.17 | 3,676.00 |
| 17794 | PV-9-2026-000025 | 2026-11-14 | 6,773.00 | 16 | 6,773.00 | 4,959.00 |
| 20027 | PV-9-2026-000046 | 2026-12-08 | 2,456.77 | 4 | 2,456.77 | 2,446.98 |
| 23606 | PV-9-2026-000056 | 2026-12-16 | 2,261.01 | 14 | 2,261.01 | 505.71 |

Combined baseline for the nine vouchers:
- Voucher totals: 82,606.23 USD
- Mali Cash credits: 82,606.23 USD
- Target rent debits: 33,779.69 USD
- Each voucher independently balanced at baseline.

Voucher 3095 contains two separate rent debit lines (Rent Depot 3,947.00 and Rent Shop 5,263.00) and many unrelated expense/cash pairs. Both rent lines must be treated separately; the voucher itself must remain one voucher.

Voucher 8531 contains a Rent Shop line as well as a large HADI L'SHI Credit line and other unrelated lines. Do not alter the HADI credit or any unrelated expenses.

Voucher 17794 contains Rent Depot 2 plus agency, shop, transport, arrangement and offloading expense lines. Only the 4,959.00 rent debit is in scope.

Voucher 23606 contains Rent Zakaria House 505.71 and Guarantee Zakaria House 1,011.42, plus transport, gas, shop expenses, tickets and commission. Only the rent debit is part of prepaid rent; the guarantee and all other lines must remain separate and untouched in Phase 4 unless separately approved.

## 6. Confirmed rental coverage supplied by owner

These dates/amounts are owner-confirmed and should be treated as the migration specification. Preserve original voucher payment dates independently of the covered rental periods.

### Depot 1
- Monthly rent: 750,000 CFA.
- 2026-01-28 payment 3,947.00 USD covers February–April 2026.
- 2026-04-28 payment 4,018.00 USD covers May–July 2026.
- 2026-07-28 payment 3,763.00 USD covers August–October 2026.
- 2026-10-31 payment 3,676.00 USD covers November 2026–January 2027.
- Paid through 2027-01-31.

### Rent Shop
- Monthly rent: 500,000 CFA.
- 2026-01-28 payment 5,263.00 USD covers December 2025–May 2026.
- 2026-06-01 payment 2,693.00 USD covers June–August 2026.
- 2026-09-02 payment 2,508.00 USD covers September–November 2026.
- 2026-12-08 payment 2,446.98 USD covers December 2026–February 2027.
- Paid through 2027-02-28.

### Depot 2
- Monthly rent: 1,000,000 CFA.
- 2026-11-14 payment 4,959.00 USD covers 2026-11-15 through 2027-02-15.
- Next payment due 2027-02-15.

### Zakaria House
- Contract starts 2026-12-16.
- Monthly rent: 310,000 CFA.
- 2026-12-16 payment 505.71 USD covers the first month, 2026-12-16 through 2027-01-15.
- Guarantee: two months at 310,000 CFA each = 620,000 CFA, paid as 1,011.42 USD.
- Guarantee is refundable and not rental expense.
- Agency commission of 252.85 USD and ticket expense of 473.08 USD are separate and must not be included in prepaid rent.

## 7. Cash and voucher baseline

- Mali Cash account ID: 380.
- Its net debit ledger movement across live, non-optional vouchers at audit time: 3,993.46 USD (this is a ledger movement figure, not independently certified cash-on-hand).
- The nine affected vouchers have combined Mali Cash credits of 82,606.23 USD.
- Each of the nine affected vouchers is balanced.
- No bank-account balance or full cash-on-hand reconciliation was certified in this Phase 1 report.
- No dashboard Net Position snapshot was available through the read-only database query, so a complete Net Position baseline remains a required Phase 1 follow-up before any data-changing work.

## 8. Backup / restore blocker

A Render database named database-copy (ID dpg-dbhg2l08v5cc738d6iv0-a) exists, but its last updated timestamp is 2026-12-10T10:50:07Z. It predates the latest target voucher dated 2026-12-16 and is therefore NOT a valid current pre-change backup for this task.

The available Render connector exposes read-only SQL queries and database metadata but no snapshot, backup, restore, or clone-from-current-primary operation. No fresh database snapshot was created by this phase. Do not treat database-copy as a current backup.

Before Phase 1 can be marked fully complete and before any production write is permitted:
1. Create a fresh Render PostgreSQL backup/snapshot of primary dpg-d75mfh0ule4c73ctksfg-a using an approved Render backup/restore workflow.
2. Record its immutable identifier and timestamp.
3. Verify that restore is possible to an isolated database.
4. Capture a complete Mali trial balance and official Net Position dashboard snapshot as of the same cutoff.
5. Store the baseline report and snapshot metadata in the branch without secrets or connection strings.

## 9. Phase 1 completion status

Completed:
- Dedicated branch created from current main.
- Main commit pinned.
- Existing Mali rental accounts inventoried.
- Nine affected vouchers and ten rent lines identified.
- Voucher totals, line counts, cash counterpart credits and balance checks captured.
- Existing Mali ERP Rentals tables inventoried.
- Owner-confirmed coverage schedule recorded.
- Existing prepaid recognition and voucher correction code paths inspected.
- Key architectural incompatibilities documented.

Outstanding blockers:
- Fresh current database backup/snapshot and isolated restore verification.
- Complete official Mali trial balance and Net Position snapshot.
- Verify exact existing unit-to-rental mapping and capture full unit metadata.

No production records, vouchers, account balances, or deployments were changed during Phase 1.


## 10. Unit metadata and raw ledger baseline

Existing Mali ERP unit records:
| Unit ID | Module | Unit number | Unit type | Location group | Active |
|---:|---|---|---|---|---|
| 45 | ERP | MALI #1 | SHOP | MALI | true |
| 46 | ERP | MALI DEPOT | SHOP | MALI | true |

These generic unit labels do not establish a reliable mapping to all four owner-named rentals. Depot 1, Depot 2, Rent Shop and Zakaria House must not be attached to units by guesswork. Phase 2 must either verify the correct mapping with source evidence or create distinct units with appropriate unit types.

Raw live/non-optional voucher ledger net movement by account type (USD; debit positive, credit negative), captured read-only:
| Account type | Net debit movement |
|---|---:|
| Asset | 67,116.74 |
| Bank | 1,754.00 |
| Cash | 3,993.46 |
| Direct Expense | 430,802.16 |
| Expense | 1,168,511.11 |
| Income | -1,069,266.65 |
| Indirect Expense | 88,417.43 |
| Intercompany | 209,761.50 |
| Liability | -705,684.22 |
| Loans | 4,758.04 |

This is a raw account-type ledger movement extract, not a certified trial balance or official Net Position report. It must not be used as a substitute for the ERP's official financial reports.

