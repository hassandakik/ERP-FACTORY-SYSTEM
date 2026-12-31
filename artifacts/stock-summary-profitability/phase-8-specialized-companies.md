# Phase 8 — Factories, retail, supplier partner and Hassan Trading

No accounting data was changed. No deployment, migration or merge.

## What was built

| Company | Source of the figures | Files |
|---|---|---|
| Beirut Factory, German Goods | Raw lots, mixes and bales, undone from the recorded row history to the first and last day asked for | `factoryHistory.ts`, `readFactoryHistory.ts`, `factoryBaleStock.ts`, `factoryBaleLines.ts`, `factoryLotLines.ts`, `readFactoryEvidence.ts`, `readFactoryCompany.ts` |
| Online Retail | Retail stock movements, undone from the current shop stock | `retailLines.ts`, `readRetailCompany.ts` |
| Hassan Trading | Its trading accounts in the ledger; it keeps no stock | `readTradingCompany.ts` |
| GC | ERP stock (Phase 7); margin shown apart as the supplier's | `readErpCompany.ts`, `buildReport.ts` |

## Rules

- **Factory stock** has three stages, never overlapping: raw material not yet used (kg), mixes not yet pressed (kg), and bales (BL). Kilograms and bales are never added together.
- **Which bales are stock or sold** follows the factory's own valuation rules (`factoryStockValuation`). A bale on an unfinished order is still stock.
- **Factory sales** are bales on invoiced orders at the price on the order line. A bale that left without an invoice is listed with its reason, and is not a sale.
- **Factory history was first recorded on 3 November 2026.** A factory period can start from 4 November. An earlier period is answered with "not recorded" and that date, never with zeros.
- **Factory mirrors** in ERP companies stay excluded, so the same bales are not counted in two companies.
- **Retail cost** is the cost saved on the sold line, purchase, transfer or sack. A cost edited without a movement is shown as an adjustment.
- **Hassan Trading** books each container's sale, purchase and cost, and takes each back by an equal journal. The goods are counted once, as inwards of the company that receives them.
- **Several companies together:** what one company sold to another is not taken out. The report carries `includesTradeBetweenCompanies` so the page and the exports can say so.

## Verification, 1–31 December 2026, production data read on 31 December

The real services were run on read-only exports loaded into a disposable local database.

| Company | Opening | Inwards | Outwards | Adjustments | Closing | Net sales | Cost of sales | Gross profit | Margin |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Beirut Factory | 860,442.40 | 488,142.70 | 544,837.47 | 34,328.91 | 838,076.54 | 301,289.50 | 241,978.00 | 59,311.50 | 19.69% |
| German Goods | 0.00 | 20,380.49 | 8,855.42 | 0.01 | 11,525.08 | 0.00 | 0.00 | 0.00 | — |
| Online Retail | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 235.00 | 0.00 (not recorded) | 235.00 | not usable |

Factory inwards and outwards include the move from raw material to mix and from mix to bale. They are factory throughput, not purchases.

| Check | Result |
|---|---|
| Beirut Factory closing against the live factory valuation | 838,076.54 / 838,076.51; $0.03 is rounding per lot |
| German Goods closing against the live factory valuation | 11,525.08 / 11,525.08 |
| Beirut Factory sales against the ledger | 301,289.50 / 301,809.50; one order differs, below |
| Online Retail pieces and sales | 231 pieces, equal to live stock; $235.00 equal to the ledger |
| Hassan Trading, sales, purchases and cost accounts | Each $5,687,799.60 debit and $5,687,799.60 credit; JNAH accounts $5.00 each way; net zero |

The Hassan Trading check was run directly in production with the adapter's SQL. The Phase 1 and 4 notes ask for a separate commercial source for its $5,638,609.13 of sales: these are the same goods passed on at cost, and they leave no profit in the ledger.

## Differences found, not corrected

- **Beirut Factory order 259 (INV-012007):** its bales add up to $11,363. The invoice and the ledger say $11,883, $520 more.
- **Beirut Factory bales without a cost:** 909 rows, of which 217 bales were sold in December. Their cost of sales is zero, so the factory's gross profit is too high by an unknown amount. 143 of them are on order 267, which also has no prices.
- **Beirut Factory, cost changes:** $34,328.91 of stock value changed with no goods moving.
- **German Goods:** all 54 bales have no cost, although $4,427.71 of raw material was pressed into them. That value is in no stock figure.
- **Online Retail:** none of the 231 pieces has a cost. Its profit cannot be used until costs are entered.
- **Factory sales in a foreign currency at the counter** have no dollar amount on the bale, and are reported as unknown. There was none in December.

## Limits

- The factory figures depend on the row history being complete. The `history-coverage` check counts rows that could not be followed.
- The companies' sales to each other were not measured. That is part of Phase 11.
