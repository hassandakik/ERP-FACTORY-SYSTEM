# System performance audit — Phases 2–5

Recorded December 4, 2026 on `feature/system-wide-performance-optimization`, following the Phase 1 completion commit `93acd35bfa4fa15f59296f6f3ab28d04bddc6ccd`.

## Completion scope

These phases retain the existing performance implementations and close the remaining correctness gaps found during verification. Each evidence file identifies the implementation revision, comparison baseline, test commands, source hashes, measurement method and limitations.

| Phase | Completed work | Evidence |
|---|---|---|
| 2 — Stock Entry History and Bale Explorer | Company-scoped query reuse and cancellation, lazy group details and worker selection, progressive history loading, mobile scrolling and complete report reads. Imported group identity and filtering now include stored labels; stable pagination includes article code. Explicit timestamp offsets display correctly. | [Phase 2](phase2.json) |
| 3 — Factory Net Position and ERP Net Profit | Aggregate ledger and OTW reads, shared report inputs and FX lookups, date and company isolation, cancellation and existing retry behavior. Exact balance and valuation parity was checked against the preceding implementation. | [Phase 3](phase3.json) |
| 4 — Accounts and ledger statements | Batched directory balances, bounded mounting of account rows, cursor-based statement loading, complete search and print access, and unchanged historical balances. | [Phase 4](phase4.json) |
| 5 — Payroll & Benefits and Daybook | Lazy tab reads, batched worker due inputs and draft bonus refresh, consistent salary/bonus snapshots, complete paginated Daybook reads and batched journal export details. | [Phase 5](phase5.json) |

## Correctness gaps closed

### Imported history groups and dates

Historical imports can have missing worker, product or location IDs while retaining distinct names and article codes. The previous ID-only group key could reuse the wrong details during expansion or reassignment. Group identity now matches the SQL grouping fields. Detail requests bind the exact nullable labels, and the client checks returned groups before using their bale IDs.

Both paginated and complete history results use the same order, including article code as the final tie-breaker. The regression fixture contains 263 imported groups and 526 bales with otherwise tied grouping fields, crossing both the 100- and 250-group page limits. A separate formatting correction recognizes explicit numeric timezone offsets without appending another timezone suffix.

### Payroll reads after bonus attachment

An approved outstanding production bonus could update a draft payroll during a read while the response retained its earlier salary values. A second request could encounter the same mismatch after another read attached the allocations.

The response now obtains current bonus and net salary amounts together with deductions, advances, overtime pay, overtime hours and the production-bonus breakdown in one company-scoped SQL statement. This also handles reads that find no remaining allocations to attach. Refresh remains limited to drafts; the final snapshot supports all returned statuses and remains a batch operation. Existing allocation decisions, salary arithmetic and attachment locking are preserved.

The regressions cover the first response and deterministic overlapping requests on both payroll lists and the summary endpoint. Additional cases interleave a real payroll PATCH with each list, summary and worker-history read, checking the edited operands and the resulting net salary together. All 28 focused payroll cases pass, including the four manual-edit overlaps that reproduced the earlier mismatch.

## Verification

| Phase | Passing tests | Coverage |
|---|---:|---|
| 2 | 63 | History expansion/reassignment, request reuse and cancellation, timestamps, Bale Explorer, and real PostgreSQL history pagination |
| 3 | 83 | Live and historical reports, FX precision and cutoffs, supplier/customer/employee balances, rental and OTW sources, and report UI requests |
| 4 | 299 | Account directories, balances, statement pagination, dates, continuous and offset cursors, search, keyboard access and print behavior |
| 5 | 184 | Payroll/benefits tab queries, due calculations, bonus decisions, concurrent reads and edits, Daybook filters, pagination, totals and export behavior |

These are per-phase counts; some suites also support another phase. The individual evidence files record the final suite outcomes. Repository checks and the final build are recorded in [validation.json](validation.json).

Additional comparisons verified exact directory responses, all 3,000 fixture vouchers across 30 statement pages, and identical continuous/offset balances. Daybook workbook comparisons cover currency-specific values, styles, merges and date boundaries.

## Local performance results

| Measured workload | Before p95 | After p95 | Work reduction |
|---|---:|---:|---|
| Factory Net Position live ledger aggregation | 446.72 ms | 46.98 ms | 29,694 returned ledger rows reduced to 120 account aggregates; two queries reduced to one |
| Factory Net Position historical ledger aggregation | 359.34 ms | 45.75 ms | 28,532 returned ledger rows reduced to 120 account aggregates |
| ERP dated OTW aggregation | 60.30 ms | 11.14 ms | 3,031 returned container rows reduced to one aggregate |
| Factory Accounts directory handler | 823.56 ms | 459.55 ms | 27 SQL calls reduced to 20 |
| ERP Accounts directory handler, book basis | 955.99 ms | 218.17 ms | 26 SQL calls reduced to 13 |
| ERP Accounts directory handler, default FX basis | 1,054.15 ms | 378.09 ms | 34 SQL calls reduced to 21 |
| Ledger continuous first page | 47.66 ms | 19.04 ms | Same five SQL calls, less statement processing |
| Ledger continuous continuation | 37.57 ms | 12.52 ms | Same three SQL calls, less statement processing |
| Worker amount-due batch | 117.32 ms | 31.89 ms | Five SQL calls reduced to one |
| Payroll list, 3,843 rows | 609.05 ms | 158.60 ms | 774 SQL calls reduced to seven; exact response preserved |
| Daybook 250-row page from 8,030 matching rows | 4,051.49 ms | 146.14 ms | Expensive projections follow page selection; exact rows and count headers preserved |
| Daybook transaction-type options | 4,000.33 ms | 65.17 ms | Dedicated compact options response |
| Complete Daybook export data | 4,389.03 ms | 487.60 ms | All 8,030 rows and 4,110,092 response bytes match |

The Phase 3 comparisons use five alternating measured pairs after two warmups; nearest-rank p95 is therefore the largest sample. They measure report read/aggregation stages. Phase 4 uses 20 alternating pairs after three warmups and measures the final handlers with real PostgreSQL, excluding HTTP and authentication middleware. Values match exactly on every compared pair.

The Accounts Chromium fixture initially mounts 40 of 2,000 rows. Warm mount p95 is 73.1 ms for ERP and 75.6 ms for Factory, with no warm API requests. Search, full native find, last-row access, cross-chunk keyboard navigation, complete printing and mobile grouped children passed. This fixture uses mocked network responses; authenticated application browser measurements remain in the [Phase 1 baseline](../system-performance-phase1/README.md).

Daybook database timings use 12 measured pairs for the page and filter options, and four pairs for complete export data, after two warmups. Every current page was also checked against the complete baseline export: 33 pages returned all 8,030 distinct rows in the same order, with correct totals. Workbook parity checks cover 298 cells across USD, EUR, GBP and ZMW, including styles, merges and date boundaries; duplicate voucher-detail reads decrease from three to two.

In the separate 1,200-row Chromium Daybook fixture, expansion p95 decreases from 745 ms to 66 ms and initial expanded mounting decreases from 1,200 rows to 40. Twenty cached remounts make zero page requests, compared with 100 previously. Full Show all, printing and a 390px last-row dialog check pass. Cached mount p95 is 48 ms; single cold observations are 316 ms before and 326 ms after. These are mocked-network page measurements.

## Release boundary

This record covers completion and verification on the performance branch. The measurements above use isolated local fixtures. The [production baseline](../system-performance-phase1/production-baseline.md) supplies the comparison workload for release verification against the exact deployed revision.
