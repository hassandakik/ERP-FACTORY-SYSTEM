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



## 11. Owner-provided fresh backup status (2026-12-17 update)

The owner reports that a fresh Render production backup/export is ready.

At the time of this addendum:
- Backup is reported ready by the owner.
- Backup ID/name, exact source point-in-time, completion timestamp, checksum, and Render recovery metadata have not yet been supplied in this audit record or independently verified through the Render connector.
- No restore has been verified.
- The cloud workspace used for attempted restore lacks PostgreSQL 18 and sufficient persistent storage.
- No paid database was created.
- Existing `database-copy` was not overwritten.
- No production accounting records were changed.

Therefore, backup creation is reported as complete but remains **not independently evidenced in this report**, and isolated restore verification remains outstanding. The old `database-copy` must not be treated as the fresh backup.

## 12. Official Trial Balance evidence — 2026-12-17

The owner supplied the private XLSX export `Mali-Trial-Balance-2026-12-17`. It was inspected locally for this audit; the private workbook itself was not committed to GitHub.

Recalculated directly from the workbook's account rows:

| Trial Balance measure | Debit USD | Credit USD | Difference (Dr-Cr) |
|---|---:|---:|---:|
| Opening | 732,754.15 | 523,376.91 | 209,377.24 |
| Period activity | 4,536,523.88 | 4,533,969.33 | 2,554.55 |
| Closing | 1,996,033.72 | 1,784,101.93 | 211,931.79 |

The report's closing imbalance is exactly the opening imbalance plus the period activity imbalance:
209,377.24 + 2,554.55 = 211,931.79.

### Period activity breakdown by report row kind

| Kind | Activity debit | Activity credit | Net debit |
|---|---:|---:|---:|
| Ledger | 4,038,145.19 | 3,883,384.34 | 154,760.85 |
| Customer | 433,547.69 | 396,038.97 | 37,508.72 |
| Employee | 39,831.00 | 42,699.52 | -2,868.52 |
| Supplier | 25,000.00 | 211,846.50 | -186,846.50 |
| **Total** | **4,536,523.88** | **4,533,969.33** | **2,554.55** |

### Opening imbalance composition

Opening debit balances:
- HADI L'SHI Credit (HADCRD): 704,860.15 USD
- Mali Cash (CAS): 20,000.00 USD
- Payroll Deposit Expense: 7,894.00 USD
- Total opening debits: 732,754.15 USD

Opening credit balances:
- MALI GOODS CREDIT (PCT-SUP-13): 515,098.65 USD
- Mohammad Khatoun (employee): 7,894.00 USD
- Yousof NIANA customer account (CUST008): 384.26 USD
- Total opening credits: 523,376.91 USD

Opening difference: 209,377.24 USD debit.

The employee opening credit of 7,894.00 USD is paired in the Trial Balance opening columns with a 7,894.00 USD debit opening balance in Payroll Deposit Expense. These two opening balances offset each other in the aggregate. The remaining 209,377.24 USD opening imbalance is unresolved. No balancing entry or adjustment is authorized by this audit.

## 13. Exact trace of the preliminary 200,163.57 USD SQL figure

A read-only SQL decomposition was performed against the primary database using company scope MALI (company_id=9), live non-optional vouchers, and the same period cutoff used by the Trial Balance.

The earlier 200,163.57 USD figure is the net of ledger-account-linked voucher entries across all dates, not the complete Trial Balance activity total.

The exact bridge is:

| Component | Net debit USD |
|---|---:|
| Earlier all-time ledger-account-linked SQL result | 200,163.57 |
| Less pre-2026 ledger-linked activity now represented in opening balances | -7,894.00 |
| Less 2026 employee non-ledger activity (42,699.52 credit less 39,831.00 debit) | -2,868.52 |
| Less 2026 supplier non-ledger activity (211,846.50 credit less 25,000.00 debit) | -186,846.50 |
| **Complete 2026 Trial Balance activity imbalance** | **2,554.55** |

The SQL date decomposition independently returned:
- All-time ledger-account-linked net: 200,163.57 USD.
- Pre-2026 ledger-account-linked net: 7,894.00 USD.
- 2026 ledger-account-linked net: 192,269.57 USD.
- 2026 non-ledger employee and supplier net: -189,715.02 USD.
- 2026 full voucher-entry net: 2,554.55 USD.

The 2025 employee-side counterpart to the 7,894.00 USD pre-2026 ledger-linked amount is recorded in the Trial Balance as an employee opening credit of 7,894.00 USD. The 2026 employee and supplier movements are held in non-ledger voucher-entry dimensions and are omitted by a query that joins only ledger-account-linked entries.

This confirms the mathematical bridge and the precise query-scope reason for the difference. It does **not** resolve the separate 209,377.24 USD opening imbalance.

## 14. Official Net Position — owner-captured figure

The owner reports the official ERP Net Position snapshot for MALI as of 2026-12-17:

| Measure | USD |
|---|---:|
| What We Have / Assets | 743,643.17 |
| What We Owe / Liabilities | 713,716.94 |
| **Net Position** | **29,926.23** |

Arithmetic check: 743,643.17 - 713,716.94 = 29,926.23.

The exact authenticated report response/screenshot and its history-completeness metadata have not been added to the GitHub evidence directory. Treat these as owner-reported official figures pending artifact capture, not independently certified from the private CSV.

The separately supplied `Mali-Financial-Statements-2026-12-17` CSV explicitly labels itself **PROVISIONAL FINANCIAL STATEMENTS — NOT CERTIFIED** and reports an assets-minus-liabilities-and-equity residual of 211,931.79 USD. It is not interchangeable with the official Net Position snapshot above. The private CSV itself was not committed to GitHub.

## 15. Updated Phase 1 status

Completed or materially advanced:
- Dedicated development branch and baseline audit committed.
- Nine affected original payment vouchers and ten rent debit lines inventoried.
- Existing rent accounts and balances inventoried.
- Existing Mali ERP rental units and zero-contract/zero-payment state inspected.
- Private official Trial Balance XLSX recalculated and its opening, activity, and closing differences independently checked.
- 2,554.55 USD period activity imbalance reconciled to the Trial Balance rows.
- 200,163.57 USD preliminary SQL figure traced to its ledger-only/all-time query scope and reconciled mathematically to the 2026 period activity gap.
- 29,926.23 USD Net Position arithmetic checked against owner-provided assets and liabilities.

Still outstanding:
1. Record and independently verify the fresh Render backup identifier, source timestamp, completion metadata and recovery method.
2. Restore the backup into an isolated environment without creating a paid database or overwriting the existing `database-copy`.
3. Verify restored schema, data and all nine original rental vouchers against the backup source point.
4. Capture the authenticated official Net Position response/screenshot and its completeness warnings as evidence.
5. Investigate and resolve the 209,377.24 USD opening Trial Balance imbalance at source, without posting an unauthorized balancing entry.
6. Complete the certified official Trial Balance evidence package and document any residual limitations.

No production accounting records, vouchers, account balances or rental records were modified by these investigations. No merge or deployment was performed.


## 16. Fresh Render logical export identified by owner

Owner supplied the following Recovery-page export details:

- Source production database: `dpg-d75mfh0ule4c73ctksfg-a`
- Export filename: `2026-12-17T10:38Z.dir.tar.gz`
- Render Recovery page displayed creation time: 2026-12-17 10:38 UTC (12:38 p.m. Beirut).
- Owner confirmed the export was available to download by 10:56 UTC (12:56 p.m. Beirut).
- No separate export ID was displayed in the Recovery row.
- No exact completion timestamp was displayed.
- The `10:38Z` filename timestamp is the export creation time, not its completion time and not a PITR restore timestamp.
- No restore has been started or verified.
- No paid database has been created.
- Existing `database-copy` has not been overwritten.
- No production accounting records have been changed.

Classification: **fresh logical export reported available for download; restoreability not yet verified**. The filename is consistent with Render's documented directory-format logical export convention. The downloadable archive must be obtained and checked before claiming integrity or restore success.

Render's documentation states that logical exports are compressed directory-format `.dir.tar.gz` archives, retained for seven days, and restored with PostgreSQL `pg_restore --format=directory` after extraction. Render also warns that `--clean --if-exists` drops matching objects in the target schema; therefore, restore must use a disposable isolated target with no valuable data, never production or the only existing demo copy.

The cloud restore workspace reported by the owner lacks PostgreSQL 18 and sufficient persistent storage. A safe next route is to restore locally or in another already-available isolated environment that has PostgreSQL 18 client tools and sufficient disk, without provisioning a paid database. Before restore, download the archive, record its byte size and SHA-256, test archive readability with `pg_restore --list`, and verify the extracted directory structure. Do not publish the export or its connection details to GitHub.



## 17. Owner clarification of backup export timing

The owner clarified the Render Recovery page entry:
- Exact export filename: `2026-12-17T10:38Z.dir.tar.gz`.
- Render UI creation time: 2026-12-17 10:38 UTC.
- Owner observed the download was available by 10:56 UTC.
- The 10:38 timestamp is creation time only.
- Completion time is not separately shown.
- No export ID is displayed.
- This is a logical export archive, not a PITR restore point.
- No restore was started.

This improves the backup provenance record: the export is identified by its exact filename and was reported available for download. It still does not prove that the archive has been downloaded, is intact, or can be restored. Those require archive size/hash, `pg_restore --list`, and a successful isolated restore test.

## 18. Opening imbalance source records — additional read-only trace

The raw opening-balance records were queried again from the primary database, scoped to MALI (company_id=9). This identifies the exact source rows contributing to the 209,377.24 USD opening imbalance:

| Source record | ID | Code | Name | Opening side | Amount USD | Created |
|---|---:|---|---|---|---:|---|
| Ledger account | 383 | HADCRD | HADI L'SHI Credit | Dr | 704,860.15 | 2026-01-07 09:26:34 |
| Ledger account | 380 | CAS | Mali Cash | Dr | 20,000.00 | 2026-01-07 09:16:53 |
| Supplier | 61 | PCT-SUP-13 | MALI GOODS CREDIT | Cr | 515,098.65 | 2026-12-08 17:13:44 |
| Customer | 34 | CUST008 | yousof NIANA | Cr | 384.26 | 2026-06-11 14:32:19 |
| Employee | 104 | MOHKHA | Mohammad Khatoun | Opening field = 0 | — | 2026-01-30 11:34:40 |

The opening-side arithmetic is:
- Debits: 704,860.15 + 20,000.00 = 724,860.15 USD.
- Credits: 515,098.65 + 384.26 = 515,482.91 USD.
- Difference: 209,377.24 USD debit.

The employee opening credit of 7,894.00 USD is sourced from two pre-2026 employee-linked journal entries (not the employee master opening_balance field):
- Voucher 3100, `SAL-DEP-1769772894757`, dated 2025-11-07: employee credit 3,947.00 USD.
- Voucher 3101, `SAL-DEP-1769772905591`, dated 2025-12-07: employee credit 3,947.00 USD.
These total 7,894.00 USD and are offset by the 7,894.00 USD opening debit in the Payroll Deposit Expense ledger account. They do not contribute to the residual 209,377.24 USD.

The four remaining opening records are now identified at source-row level, but their business authorization, source documents, and intended counterpart relationships are not yet established. The 209,377.24 USD remains an unresolved opening imbalance. No journal, opening balance, account or party record was modified.

## 19. Updated status after backup filename supplied

- Fresh logical export: identified by exact filename and owner-confirmed Recovery-page availability time.
- Export completion timestamp: not exposed by Render UI; do not invent one.
- Export archive downloaded and hashed: outstanding.
- Archive integrity listing: outstanding.
- PostgreSQL 18 isolated restore: outstanding.
- Existing demo database: preserved; not overwritten.
- Paid database: none created.
- Production accounting: untouched.
- Opening imbalance: exact four residual opening source rows identified; underlying authorization/counterpart cause unresolved.


## 20. Depot 1 historical CFA evidence — owner review and same-day ERP rate confirmation

Owner supplied the following review from the original voucher narrations and same-day Mali ERP exchange-rate records. The three same-day exchange rates were independently re-read from `exchange_rates` for company_id=9:

| Voucher date | Voucher / rent book USD | Narrated CFA rent | Same-day ERP USD→CFA rate | Rate record created |
|---|---:|---:|---:|---|
| 2026-01-28 | 3,947.00 | Not shown | No rate record | — |
| 2026-04-28 | 4,018.00 | 2,250,000 CFA | 560 | 2026-04-28 08:38:19 UTC |
| 2026-07-28 | 3,763.00 | 2,250,000 CFA | 598 | 2026-07-28 11:34:51 UTC |
| 2026-10-31 | 3,676.00 | 2,250,000 CFA | 612 | 2026-10-31 07:59:13 UTC |

The database contains no USD→CFA `exchange_rates` row effective on 2026-01-28. The first later row in the inspected date range is 570 effective 2026-01-30, followed by 560 effective 2026-01-31. Neither may be substituted for the January 28 rate.

The January 28 original voucher entry (Rent Depot, entry ID 11335, voucher ID 3095) has narration `Payment - Rent Depot`, no CFA amount, and no voucher-level or entry-level historical FX fields. Its paired Mali Cash credit is entry ID 11336 for USD 3,947.00. No same-day CFA transaction/entry was found in MALI's live non-optional vouchers for Jan 27–29 using transaction currency CFA, transaction amount at least 2,000,000 CFA, or narration containing 2,250,000. This search does not rule out an external receipt, cashbook, paper record or unlinked bank/FX evidence.

### Important whole-USD rounding finding in the new conversion validator

The current helper `buildHistoricalRentAllocation` requires:
`round(USD book amount × historical rate to whole CFA) = exact CFA obligation`.

That equality does not hold for the three owner-evidenced payments because the original voucher amounts are rounded to whole USD:

| Date | Posted USD × same-day rate | CFA obligation | Difference |
|---|---:|---:|---:|
| Apr 28 | 4,018 × 560 = 2,250,080 | 2,250,000 | +80 CFA |
| Jul 28 | 3,763 × 598 = 2,250,274 | 2,250,000 | +274 CFA |
| Oct 31 | 3,676 × 612 = 2,249,712 | 2,250,000 | -288 CFA |

However, the exact CFA obligation divided by the same-day rate produces USD values that round to the original whole-dollar voucher amounts:
- April: 2,250,000 / 560 = 4,017.857143 USD → 4,018 USD.
- July: 2,250,000 / 598 = 3,762.541806 USD → 3,763 USD.
- October: 2,250,000 / 612 = 3,676.470588 USD → 3,676 USD.

Therefore the current strict validator will reject these three evidenced payments despite the same-day rate and narration being consistent with whole-USD rounding. Before any preview can pass, the implementation must distinguish:
1. Original USD book cost (preserve exact posted voucher debit).
2. Contractual/narrated CFA rent obligation (750,000 CFA × 3 months).
3. Same-day ERP FX rate evidence.
4. Rounding difference caused by whole-USD posting precision.

A reviewed validation should accept only if the exact USD equivalent of the evidenced CFA obligation, rounded to the original voucher's whole-USD precision, equals the original USD book amount; it must record the CFA rounding residual transparently and must not silently change the original voucher, book cost, CFA rent amount, cash credit or create a separate cash/voucher posting. Add focused tests for the three observed rounding cases and for a mismatch exceeding half a USD. Do not merely loosen the tolerance without documenting the rule.

### January evidence status

January remains a hard hold. The confirmed Feb–Apr coverage and monthly contractual rent imply a contractual rent obligation of 2,250,000 CFA, but that is not proof of the actual CFA settlement amount or the exchange rate used on 2026-01-28. Do not infer a January rate from $3,947, the contractual rent, the later Jan 30 rate, or any other nearby rate. Obtain the original receipt, money-exchange slip, contemporaneous cashbook/settlement record or another owner-approved source. If unavailable, do not convert January or mark Depot 1 fully ready.

No production records were changed during this evidence review.


## 21. Depot 1 whole-USD FX rounding implementation update

Owner reports that commit `7d3e18566317d27fc6c623e09ce8dc19c3663fea` was pushed to the same feature branch. The commit was inspected. It adds:
- A separate settlement-CFA amount to the reviewed payment input.
- Same-day ERP exchange-rate and rent-narration verification.
- Explicit rounding residual storage for audit only.
- A documented original rent account/prepaid account/source voucher digest and monthly preimage for successful undo.
- A lifecycle preview for historical recognition and reversal.
- Tests for the three observed whole-dollar rounding residuals and rejection outside the defined half-dollar interval.

Owner reports disposable PostgreSQL tests recognized USD 11,728.00 at original book cost and left USD 3,676.00 prepaid at October 31; successful audited undo restored all four original rent debit accounts and reversed recognition journals without cash movement. Duplicate operations were blocked and forced failure rolled back the undo. These test results are owner-reported; no production conversion was performed.

### Important source/evidence limitation

The new evidence verifier requires a rent-specific CFA amount in the source voucher narration or header description and a same-day company exchange-rate record. It does not infer settlement CFA from USD or from the rental contract. This correctly leaves January blocked.

The three later payment facts:
- Apr 28: narration 2,250,000 CFA and same-day USD/CFA rate 560.
- Jul 28: narration 2,250,000 CFA and same-day USD/CFA rate 598.
- Oct 31: narration 2,250,000 CFA and same-day USD/CFA rate 612.

The January 28 voucher has no CFA amount in its Rent Depot narration, no voucher description, no Jan 28 exchange-rate row and no contemporaneous linked CFA settlement entry found in the read-only search. The Jan 30 rate 570 is not a valid substitute.

Therefore:
- Depot 1 four-payment batch preview remains blocked.
- Do not convert April, July and October separately.
- Do not use synthetic January fixture evidence for live review.
- No live voucher, Rentals payment, rental account, or cash record has been changed.
- Live apply remains disabled.
- No merge or deployment has occurred.

### Exact acceptable January evidence to unblock

Obtain one contemporaneous source that establishes the actual CFA settlement amount and rate used for the Jan 28 payment, such as:
1. Original exchange receipt or money-exchange slip dated Jan 28.
2. Cash settlement record or cashbook entry showing CFA paid and the USD/CFA conversion.
3. A bank/FX transaction receipt or external exchange-agent statement linked to the rent payment.
4. Original landlord receipt explicitly recording the CFA amount received and settlement date, paired with a reliable contemporaneous rate source.

A contract amount of 2,250,000 CFA alone proves the obligation, not the actual settlement or exchange rate. A nearby Jan 30 rate is not acceptable.

The owner has not supplied the January receipt/settlement evidence yet. Until it is supplied and independently reviewed, all four Depot 1 conversions remain on hold.


## 22. Owner attestation of January CFA settlement and recheck of all ERP FX stores

Owner has now explicitly confirmed that the January 28, 2026 Depot 1 rent settlement was **2,250,000 CFA**, covering February–April 2026. Record this as an owner attestation of the CFA settlement amount; do not misrepresent it as a receipt or contemporaneous voucher narration.

A fresh read-only search of Mali's FX records was performed after the owner asked to check the system exchange rates:

- `exchange_rates`, company_id=9, 2026-01-20 through 2026-02-05: rows exist for Jan 30 (570), Jan 31 (560), Feb 4 (595), Feb 5 (559); **no Jan 28 row**.
- `fx_rate_quotes`, company_id=9, same date range: the same company-source quote rows only; **no Jan 28 row**.
- `factory_fx_rates`, same date range: **no rows**.

Thus the ERP system does not currently contain a January 28, 2026 rate in any of these inspected FX stores. The Jan 30 570 rate is a later effective-date rate and must not be substituted. Public market reference rates, if found, are not proof of the rate actually used in this private settlement and must not be inserted as transaction evidence.

Current January evidence state:
- CFA settlement amount: owner-attested 2,250,000 CFA.
- Payment date: 2026-01-28.
- USD book cost: 3,947.00.
- Rental coverage: February–April 2026.
- Same-day ERP historical FX rate: missing.
- Original receipt/cashbook/settlement rate evidence: not supplied.

The conversion verifier currently requires both a rent-specific source CFA amount and an exact same-day ERP exchange-rate row. It will therefore continue to refuse the January payment until a reviewed owner-attestation path is explicitly implemented or the original contemporaneous rate evidence is supplied. Do not fabricate a Jan 28 exchange_rates row or alter the historical rate table merely to make the preview pass.

Owner attestation may be accepted as the source for the actual CFA obligation only if the implementation is explicitly revised to record the attestation type, attesting owner, timestamp, reason and supporting statement as evidence distinct from original documentary proof. The missing historical rate must remain null/unverified; the live conversion must not proceed while the required rate is missing. The owner may separately decide whether to authorize a controlled owner-attested rate exception, but no such exception has yet been approved.

No production voucher, exchange-rate row, rental payment, contract, account or cash balance was changed during this investigation.


## 23. Owner attestation of January 28 historical exchange rate

Owner has now explicitly attested that the USD/CFA exchange rate actually used for the 2026-01-28 Depot 1 settlement was **570 CFA per USD**.

This is an owner attestation, not a Jan 28 exchange_rates row or a documentary receipt. The ERP contains a separate company rate of 570 effective 2026-01-30 (exchange_rates.id=1, created 2026-01-30T10:02:11.654489Z). This later record corroborates that 570 was in use shortly after the payment, but it does not change the effective date of the Jan 28 owner attestation and must not be represented as a Jan 28 system record.

Owner-attested January figures:
- Voucher: PAYMENT-1769767729303, 2026-01-28.
- Rent Depot debit: 3,947.00 USD.
- Actual settlement obligation/amount confirmed by owner: 2,250,000 CFA.
- Owner-attested rate: 570 CFA/USD.
- Exact USD equivalent of CFA obligation: 2,250,000 / 570 = 3,947.368421... USD.
- Original voucher amount rounded to whole USD: 3,947 USD.
- Rounding residual defined as (book USD × rate) − settlement CFA: (3,947 × 570) − 2,250,000 = **−210 CFA**.
- Absolute residual 210 CFA is within the half-dollar tolerance of 285 CFA at rate 570.
- Contract coverage: February–April 2026.

This matches the existing whole-USD rounding model used for April, July and October. The Jan 28 rate must be persisted as an explicitly typed owner-attested historical rate, with attesting owner, attestation timestamp, reason/source text, and a link to the original voucher/payment. Do not insert a fabricated Jan 28 row into `exchange_rates` or rewrite the existing Jan 30 rate. The preview must display the Jan 28 rate as owner-attested and Jan 30 rate as later corroboration.

**Remaining implementation requirement:** update `verifyDepotHistoricalFx` and the batch schema so the January payment can pass only through a separately coded, auditable owner-attestation evidence path. The ordinary documentary path must continue to require same-day narration and rate. The owner-attested path must require the exact owner role, record the attestation metadata, retain the later Jan 30 rate only as corroboration, and enforce the same settlement/whole-dollar tolerance. Add regression tests proving:
1. 2026-01-28 rate 570 passes only with owner attestation.
2. The same request without owner attestation fails.
3. Jan 30 rate is never silently treated as Jan 28 rate.
4. Incorrect CFA amount or a rate outside the whole-dollar tolerance fails.
5. The audit record identifies the source as OWNER_ATTESTATION, not documentary proof.

No live conversion has been executed. No production exchange-rate row or voucher has been changed.


## 24. Live setup update — owner-reported and read-only verified (2026-12-17)

Owner reports that the live ERP now contains:
- Unit #84: `MALI DEPOT 1`, type SHOP, created as a separate unit.
- Ledger account #4920: `Prepaid Rent – Mali`, Current Asset, zero opening balance, zero voucher entries.
- Generic unit #46 was not modified.
- The original 48 voucher entries were re-read after setup and remained unchanged, including the combined original Mali Cash credits of 48,552.45 USD.

A read-only query against the live Mali ledger_accounts table independently confirms account #4920 exists with:
- Code: `PREREN–MAL`
- Name: `Prepaid Rent – Mali`
- Type: Asset
- Debits: 0.00 USD
- Credits: 0.00 USD

The same query found no existing account named or coded as a qualifying `Rental Expenses – Mali` expense leaf. Existing rent expense accounts remain:
- Rent House (#465), zero activity.
- Rent Shop (#466), 12,910.98 USD debit.
- Rent Depot (#473), 15,404.00 USD debit.
- Rent Expense (#3890), zero activity.
- Rent Depot 2 (#4814), 4,959.00 USD debit.
- Rent Zakaria House (#4907), 505.71 USD debit.

No new expense account was created in this audit. A suitable rental expense leaf must be created or explicitly selected only after its account code, type, parent and reporting behavior are reviewed. Do not use a generic or unrelated expense account by assumption.

### Contract creation hold

The unit #84 remains vacant. The live contract form offers only an active `Start Contract` operation, not a non-posting draft. A backdated active contract could create due periods that the scheduled rental posting worker may process. Therefore no contract was started.

Required before live contract setup:
1. Owner supplies the actual lease party/tenant name exactly as it should appear on the contract.
2. Implement or identify a non-posting draft contract setup path.
3. Verify the scheduled due-period and posting workers ignore draft contracts.
4. Verify no journal, due collection, payment voucher, receivable or cash movement is created by saving a draft.
5. Add authorization, tenant/company scoping, audit and regression tests.
6. Only then convert the reviewed draft to an active contract under explicit owner approval, with historical coverage periods and no unintended automatic postings.

### Fresh preview / financial schedule

The owner supplied a refreshed read-only 48-entry preview dated 2026-12-17 12:42:23 UTC. It confirms all four source vouchers balance and all 48 original entries are unchanged. The preview still is a data-level read-only preview, not a successful in-app conversion preview.

The four proposed Rent Depot reclassifications total 15,404.00 USD. The original full Mali Cash credits total 48,552.45 USD and remain unchanged. The Jan 28 Rent Shop debit #11319 (5,263.00 USD) and cash credit #11320 remain untouched.

At the December 17 reporting cutoff, the schedule is:
- Rental expense eligible through November 2026: 12,953.33 USD (10 monthly allocations).
- December 2026 remains prepaid until month-end: 1,225.33 USD.
- January 2027 remains prepaid: 1,225.34 USD.
- Total remaining prepaid at the cutoff: 2,450.67 USD.

This schedule is distinct from the earlier October 31 test that left 3,676.00 USD prepaid. The December 17 cutoff schedule supersedes that earlier interim figure for the current preview.

### Branch/main divergence

At this audit update, GitHub compare reports:
- `feature/mali-rentals-historical-accounting`: 13 commits ahead of `main`.
- Feature branch: 24 commits behind `main`.
- Branch status: diverged.
- Files changed in the compare: 28.

Do not merge, force-push, reset, or overwrite either side. Reconcile the feature branch against the latest main in a separate integration step, preserving both lines of work. The owner reports that a separate integration copy against current main passed all 94 migrations and PostgreSQL tests; TypeScript still reports the same two payroll errors present on main. These are owner-reported integration results and should be recorded as such until their exact logs/artifacts are attached.

### Current live safety status

- No rental contract has been started.
- No Rental Expenses – Mali account has been created.
- No original voucher or voucher entry has been edited.
- No Rentals payment link has been created for the four source vouchers.
- No rental accrual or journal has been posted.
- No cash or bank movement has occurred.
- No migration payment voucher has been created.
- No merge or deployment has occurred.
- Live apply remains disabled.


## 25. Owner supplied Depot 1 lease-party name

Owner supplied the exact lease-party/tenant display name for the proposed MALI DEPOT 1 contract as: **Mohammad Khtoun**.

The live `property_contracts` schema stores this value in `tenant_name`. A read-only search of MALI's existing customer, supplier and employee records found:
- No exact customer or supplier match for "Mohammad Khtoun".
- An existing employee record #104, code `MOHKHA`, named "Mohammad Khatoun".
- The employee spelling differs from the owner-supplied lease-party spelling. Do not automatically link the employee record or change the supplied contract name based on this similarity. Confirm party identity before linking an existing party record; otherwise use the exact owner-supplied tenant display name in the rental draft.

This name is owner-provided setup data, not confirmation that the contract draft mechanism or rental expense account is ready. No contract has been created or activated.


## 26. Depot 1 non-posting contract draft feature — implementation review

Owner supplied commit `2dbfabba0201072e74f2c65f4c4d4ce29714f6a3` and the private draft specification. The commit was inspected. It adds:
- Migration `0094_mali_depot_contract_draft.sql`.
- A company-9-only `mali_depot_contract_drafts` table, separate from active `property_contracts`.
- Owner-only GET/POST endpoints for reading/saving the draft.
- Fixed DRAFT status, Jan 28 2026 start, CFA 750,000 calendar-month rent and zero opening charge.
- No activation, conversion, due-period, payment or journal action in this feature.
- RLS company scoping and application-role SELECT/INSERT grants with UPDATE/DELETE revoked.
- Unit validation for the dedicated active ERP SHOP unit named `MALI DEPOT 1`, with no active contract.
- Account validation requiring active Mali Current Asset named `Prepaid Rent – Mali` and active Mali Indirect Expense named `Rental Expenses – Mali`.
- Audit event on first draft save; exact repeat is idempotent and conflicting replacement is refused.

A read-only query of live Mali company_id=9 independently confirms:
- Unit #84: `MALI DEPOT 1`, active, SHOP.
- Account #4920: `Prepaid Rent – Mali`, active Asset.
- Account #4921: `Rental Expenses – Mali`, active Indirect Expense.
- No active contract currently exists for unit #84.

The private draft specification supplied by owner:
- Tenant display name: Mohammad Khtoun.
- No linkage to employee #104 (Mohammad Khatoun); spelling differs and identity has not been established.
- Start date: 2026-01-28.
- Billing: calendar month.
- Rent: 750,000 CFA per calendar month.
- January 2026 opening charge: zero.
- Historical payment coverage: February 2026 through January 2027; January 2027 is not a lease end date.
- No guarantee is included in this draft.

The private draft file was inspected but was not committed to GitHub because it contains the lease-party detail. Do not store a real tenant name or live draft payload in repository documentation.

### Release and save status

The draft feature is on the development branch only and has not been deployed. Consequently, the UI and endpoint are not yet available in the live ERP, and the draft is not saved in the live database. No contract has been started or activated.

Owner reports that the disposable PostgreSQL scheduled rental worker test against a saved draft created no billable periods, payments or accruals; all 30 focused checks passed. These are owner-reported test results, not production-worker execution. The feature contains no active-contract insertion path or draft activation path.

### Branch reconciliation status

GitHub comparison of the feature branch against current main reports:
- 16 commits ahead.
- 24 commits behind.
- Diverged history.
- 31 changed files.

The owner reports a separate integration copy against current main passed all 94 migrations and PostgreSQL tests; TypeScript still has the same two payroll errors as main. Do not merge, deploy or reset until the actual integration tree is reconciled and the focused tests are confirmed on the exact candidate commit.

### Remaining prerequisites before a live draft can be saved

1. Reconcile feature branch with latest main without overwriting either side.
2. Run migration 0094 on the exact integration candidate and verify schema/RLS/grants.
3. Re-run focused authorization, idempotency, company-isolation, draft immutability and scheduled-worker tests against that candidate.
4. Verify the migration cannot activate a draft and no scheduler queries the draft table as an active contract source.
5. Prepare a release for explicit owner approval. No merge/deployment is implied by the draft being ready.
6. After an approved release, authenticate as Mali Owner and save the review-only draft with unit #84, account #4920, account #4921 and tenant display name Mohammad Khtoun.
7. Read it back and verify exact values and DRAFT status.
8. Keep historical voucher conversion disabled until a fresh in-app conversion preview is generated and separately approved.

No production contract, voucher, rental payment, accrual or cash movement has been created or modified by this draft feature.
