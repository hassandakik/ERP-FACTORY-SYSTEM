# Phase 12 — Drill-down and exports

No accounting data was changed. No deployment, migration or merge.

## Drill-down

Every amount in the table opens the lines it was added up from. This works for a group, an item, a company, a location and the total.

- **Movements**: date, document, type, item, location, quantity and value. Where the profit was opened: net sales, cost and profit of each line.
- **By day, month, year and location**: the report's own columns. Each period opens where the one before it closed.
- An opening or closing balance opens every movement of the row. What left the stock is negative there, so the list adds up to the change in stock.
- Vouchers, factory invoices and containers are links. A document of another company opens only after the switch to that company has succeeded.
- Raw-material lots, mixes, shop sales and stock-ledger entries are named but have no page of their own to open. Pressed bales have no document in the factory's books, so production lines show "—".

`GET /api/reports/stock-summary-profitability/detail` takes the report's filters plus `row`, `section`, `every`, `offset` and `limit` (at most 20,000 lines). It checks the same rights as the report for every company, and is never cached.

## Exports

Excel, PDF and print are made from one list of columns and the same text as the table: open rows and open sections are exported as they stand. A second Excel file holds every item and every column. Each file names the companies, dates, filters, result of the checks and notes.

- Excel holds exact numbers, with the unit of a quantity in its own column. Mixed units (bales and kilograms) have no single number and are written as text.
- An Arabic PDF brings its own font and runs from right to left. Symbols that the PDF fonts lack, such as the star in "★ Beirut Factory★", are left out of the PDF.
- Excel needs the "Export Excel" right; PDF and print need the "Export PDF" right.
- An export of movements reads all of them. If the number of lines changes while it reads, no file is made.

## A defect found and corrected

Comparing each detail with its row showed that 28 Beirut Factory products (2,003 bales) have bales saved under different or blank category names. The product stood in the group of whichever bale came first, and a group filter would have split it. A product now takes the group most of its named bales carry. Totals per company did not change; amounts per group of Beirut Factory did.

## Evidence

Real December 2026 data, all 11 companies: the total, every group, company and location, and a sample of items.

| Checked | Result |
|---|---|
| Rows compared, alone and combined | 513 |
| Details compared with their row | 1,365 |
| Quantities, values, sales, cost and profit that differ | 0 |

For each detail: its totals equal the row, its lines add up to the amount, its categories add up to the amount, its periods add up to the row, and the last period closes on the row's closing balance.

In the browser, Lubumbashi's gross profit of $287,310.81 opened 5,474 sale lines; the exported Excel file adds up to the same amount. Beirut Factory was checked in Arabic, on screen and in PDF.

Tests: `tests/stock-summary-profitability-detail.test.ts`, the detail part of `…-routes.test.ts`, and `stockSummaryExport.test.tsx`, which compares every exported text with the rendered table.
