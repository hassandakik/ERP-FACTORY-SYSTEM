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
- Open: independently establish assigned-location and field-visibility policy for stock voucher statements, both sales drilldowns, stock transfer revision and monthly-location history, mix-batch source costs and Factory invoice comparison. Do not invent new role entitlements or weaken existing guards.
- Open: all-history pagination/filtering for oversized stock-flow, agent statements, sale returns, pressing history and bonus histories; complete deduction paging above the explicit safety limit; verify concurrent page consistency, response scopes and exports. No whole-system completion claim.
