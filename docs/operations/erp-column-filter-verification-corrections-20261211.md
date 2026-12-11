# ERP column filtering correction pass, 2026-12-11

## Approved workflow exclusions
The project owner approved finalizing the six proposed workflow exclusions (priority 5). These exclusions apply to the named interactive surfaces only. No read-only history, separate report, or audit projection is excluded by implication. Existing posting, editing, selection, approvals and payroll behavior must be preserved.

| Audit ID | Surface | Reason |
| --- | --- | --- |
| 89bed0a13c8e9c | StockTransferOrderMatrix | Operational source and destination selection, not a report |
| 75e98282b42810 | StockTransferOrder RevisionDialog | Full pending revision confirmation must remain visible |
| 3d858758acd0d8 | FactoryAttendanceCardSectionContent | Editable daily attendance sheet |
| 92f1fc2f5adc64 | PressingHourlyTargetsTable | Editable hour-by-worker target matrix |
| 699c01a8790618 | ProductionBonusWeeklyPreviewTable | Approval evidence and complete selected payout preview |
| 45db1772f57d4f | ProductionBonusWeeklySheet | Live payment selection, linked workers, correction and reversal |

## Branch status
Corrections are isolated on feature/filter-verification-corrections-20261211. No merge, deployment or production data changes have been authorized or performed. Source changes still require integration, full typecheck, build, role/tenant tests and browser/database regression tests.

- The five named open defects (003, 004, 005, 008, 009) have source corrections; 001, 002, 006 on the older filtering branches must be integrated separately.
- The Retail stock-count scope correction (007) is carried on this branch, as are scoped Retail sales history and product-price facets, chatbot directory and country activity fixes.
- Import-cycle detailed views use the existing Admin-only audit endpoint. Net-profit statement JSON reuses the existing workbook valuation/calculation under active-company authorization.
- Stock-flow partial results are labeled, not certified as complete. Agents reject known partial/unrecognized response shapes. Dashboard largest-account lists are explicitly samples. Return history is explicitly limited. Pressing remains server-paged. Bonus current-rate lookup is independent of capped history. Worker deductions load bounded, checked pages before computing totals.
- Priority 1: source corrections for all eight remaining authorization audit items have been committed. See the dedicated verification record below. Runtime certification remains open.
- Open: all-history pagination/filtering for oversized stock-flow, agent statements, sale returns, pressing history and bonus histories; complete deduction paging above the explicit safety limit; verify concurrent page consistency, response scopes and exports. No whole-system completion claim.

## Priority 1 authorization verification — source implementation

| Audit ID | Surface | Source disposition |
| --- | --- | --- |
| 7957ae12874d96 | StockItemVouchers | Active company ownership, complete company scope and financial-field grants |
| 3e783be6dafea4 | SalesReportBySaleView | Canonical company and assigned-location filter before rows, amounts or totals |
| 07a06b64b368aa | SalesReportItemsView | Same authorized dataset boundary; cross-company analytics checks target company permissions |
| 548756b9a61c94 | StockTransferOrder RevisionHistoryPanel | Read only complete revisions visible to the receiving or all originating locations |
| 6a6917b31bde12 | StockTransferOrder monthly location summary | Company and stock/location ownership, assigned location and field grants |
| 476c181c91b3f9 | StockTransferOrder monthly location detail | Same protected read boundary; POS cost permission redaction preserved |
| 880838864732f5 | MixBatchRecordedDetailsDialog | Recorded costs and cost-derived indicators redacted before returning source/batch rows; restricted editor becomes read-only |
| cc4f8dc55bf03b | FactoryInvoicing ComparisonTable | Server-side authorized comparison profile, full company scope, document/catalog price grants, hidden flags and matching company identity |

ERP authorization commit: 0eadba73f1739ce595b5f4af9435e3b59caf911a. Factory authorization commit: b2b0faf5b428441efa771eb63ce40c93f0c0dc00. The country activity follow-up checks analytics permissions for each included company, excludes assigned-location roles from company-wide aggregates, and explicitly scopes the aggregate database reads. Chatbot and Retail scope corrections from the previous correction pass remain in place.

Validation performed: strict isolated TypeScript compilation of both pure policy modules, verified against Git blob IDs 88596e6a23bd80274aefa19343da9431a188eb43 and 48ce5b828f9f2b6c042bca0321ac6732a5d342fe; 38/38 local Node assertions passed. Vitest policy tests and comparison-page regressions are committed, but the repository-level suites have not been executed here. No full repository checkout/dependencies or running test database were available. No production data changes, branch merges or deployment performed.

Release requirements: run all existing authorization, HTTP route, role/location, company-switch/cache, restricted export and Factory workflow tests on the integrated branch; verify denied users cannot obtain cost-derived facets or aggregates, permitted users retain exact totals and edit/posting workflows are unchanged. Verify performance after excluding sensitive reads from the server microcache. Reconcile the existing OTW tracking financial-field discrepancy (20 fields in the main-derived contract versus 16 in the older filtering branch) during integration; require a dedicated permission decision before financial facets are enabled. Priority 1 is source-addressed, not runtime-certified. Priority 4 remains open.
