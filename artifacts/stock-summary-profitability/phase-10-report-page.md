# Phase 10 — Report page

No accounting data was changed. No deployment, migration or merge.

## Where it is

- ERP, supplier-partner and retail companies: **Others → Stock Summary & Profitability** (`/stock-summary-profitability`), under the `sales_report` right. Also linked from the Sales Report page, the command palette and the phone Sales tab.
- Factory companies: **Finance → Stock Summary & Profitability** (`/factory/stock-summary-profitability`), for administrators.
- The API still checks every right for every company. The menu only hides what the API would refuse.

## What it shows

- Six cards: opening, inwards, outwards, closing, gross profit and margin.
- One table with the active company by default. Several or all companies can be chosen.
- Each section heading opens into quantity, rate and value. Profit opens into net sales, cost of sales, gross profit and margin.
- Each stock group opens into its items. A second view lists companies and their locations.
- Losses are red. The heading, first column and grand total stay in view while scrolling.
- Adjustments get a column only when there are any; without it, opening + inwards − outwards would not equal closing.
- Kilograms, bales and pieces are listed side by side and never added. A rate is left empty when units are mixed.
- Notes above the table state what the figures leave out: missing costs, supplier-partner profit, sales between companies, and dates before a factory's stock was recorded.
- The verification panel lists every check of each company with both figures and the difference. A status is never hidden or turned green because a filter is used.

`stockSummaryColumns.ts` holds the only definition of each column and its text. The exports of Phase 12 use the same list.

## Checked with a copy of the real data, 1–31 December 2026

| | Opening | Inwards | Outwards | Closing | Gross profit |
|---|---|---|---|---|---|
| Lubumbashi | 2,715,494.44 | 2,283,707.53 | 1,303,261.72 | 3,699,240.49 | 287,310.81 |
| Beirut Factory | 860,442.40 | 488,142.70 | 544,837.47 | 838,076.54 | 59,311.50 |
| All companies | 5,233,244.91 | 3,250,340.24 | 2,476,114.80 | 6,045,064.22 | 417,753.44 |

The page showed the same figures as the services verified in Phases 7 and 8. It was opened in a browser at desktop and phone width for Lubumbashi, Beirut Factory, GC and Online Retail.

All 11 companies together took about 3.5 seconds locally. Phase 13 measures and improves this.
