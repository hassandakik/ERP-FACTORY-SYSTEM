# Phase 7 — Profitability engine

No accounting data was changed. No deployment, migration or merge.

## What was built

| File (`server/services/reports/stock-summary-profitability/`) | Purpose |
|---|---|
| `reportRow.ts`, `shared/stockSummaryProfitability.ts` | One normalized source line for every kind of company, and the payload contract (exact decimal strings, `null` = not known) |
| `profitabilityMath.ts` | Gross sales, returns, net sales, historical cost of sales, gross profit, margin, average price and profit per unit |
| `reportTotals.ts` | Rows, item, group, location and grand totals, all from the same lines |
| `erpReportLines.ts`, `readErpCompany.ts` | ERP and supplier-partner stock from the Phase 2–6 services |
| `readErpLedgerEvidence.ts`, `reportChecks.ts` | Sales and returns against the ledger, voucher by voucher |
| `buildReport.ts`, `readReport.ts` | One report for one or several companies, read in one repeatable-read, read-only transaction |

## Rules

- Sales and cost come from the sale line saved on its own day (`total_sales`, `total_cost`). No current rate is used.
- A credit note lowers sales by its refund and the cost of sales by the cost that came back.
- Transfers, consumption, adjustments, debit notes and supplier returns are never sales.
- Ratios are worked out from totals, never averaged. A missing amount makes the total unknown, not smaller.
- A transfer inside the selection is shown per location and left out of every other total.
- A supplier partner's margin is shown for that company and left out of the profit of several companies.
- An item or group filter changes what is shown. The checks always cover the whole company scope.
- Rounding: a foreign-currency sale is converted per line on the document and once in the ledger. The difference is shown; only more than half a cent per line is a discrepancy.

## Verification, 1–31 December 2026, production data read on 31 December

Rows were exported read-only to a disposable local database and the real services were run on them. Sales, cost, returns and profit equal separate SQL totals over the source tables; closing equals the live inventory table for every item and location.

| Company | Opening | Inwards | Outwards | Adjustments | Closing | Net sales | Cost of sales | Gross profit | Margin |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Lubumbashi | 2,715,494.44 | 2,283,707.53 | 1,303,261.72 | 3,300.24 | 3,699,240.49 | 1,577,145.00 | 1,289,834.19 | 287,310.81 | 18.22% |
| Beira | 175,306.52 | 0.00 | 34,629.34 | 0.00 | 140,677.18 | 40,065.00 | 34,629.38 | 5,435.62 | 13.57% |
| Kinshasa | 512,769.15 | 199,861.45 | 309,653.23 | 0.00 | 402,977.37 | 350,440.00 | 308,201.29 | 42,238.71 | 12.05% |
| Mali | 477,657.30 | 203,378.56 | 128,292.83 | 0.00 | 552,743.03 | 120,287.37 | 128,066.49 | -7,779.12 | -6.47% |
| Jnah | 120,386.67 | 54,360.49 | 56,558.19 | -35.29 | 118,153.68 | 76,024.00 | 56,120.78 | 19,903.22 | 26.18% |
| Zambia | 183,200.58 | 509.02 | 55,908.37 | 0.00 | 127,801.23 | 66,497.19 | 55,399.49 | 11,097.70 | 16.69% |
| GC (supplier's sales) | 187,987.85 | 0.00 | 34,118.23 | 0.00 | 153,869.62 | 40,200.00 | 34,127.24 | 6,072.76 | 15.11% |

## Differences found, not corrected

- **Lubumbashi, voucher 19962 (SV-1-2026-000303):** all 15 lines saved a cost that differs from the stock value they took out, $48.90 in total. This is the whole Lubumbashi cost discrepancy.
- **GC, voucher 24512:** one line saved a cost of $53.86 and took out $44.87. With rounding on other lines the total is $9.01.
- **Mali +$0.11 and Zambia -$0.08:** currency rounding per sale line, at most two cents a voucher.
- **Valuation anomalies** (stock value left on zero quantity, or the wrong sign): Lubumbashi -$0.26, Kinshasa $682.90, Mali $69.90, Jnah -$1.53, GC $159.96.
- **Missing cost:** Kinshasa 2 rows; Jnah 39 rows and movements, including 90 bales produced at no cost.
- **Lubumbashi inventory at 66 location numbers that no longer exist:** 200,710 bales, $20,109,842.66. No report or stock page counts it, and neither does this one.
