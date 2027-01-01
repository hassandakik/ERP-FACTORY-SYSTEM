# Phase 11 — Reconciliation

No accounting data was changed. No deployment, migration or merge. Differences are reported, never adjusted away.

## The checks

| Check | Compares | Applies to |
|---|---|---|
| `stock-quantity`, `stock-value` | Opening + movements against the recorded stock, for every item at every location | ERP, partner, retail |
| `factory-live-stock` | Raw, mix and bale value against the factory's own valuation | Factory |
| `sales-ledger`, `returns-ledger` | Every sale and return against its journal; income with no sale line behind it | All |
| `cost-of-sales` | Cost saved on each sale against the stock value that left | ERP, partner |
| `trading-ledger` | Goods passed on: booked against taken back | Hassan Trading |
| `inventory-ledger` (new) | Closing stock against the ledger's stock account | Companies on perpetual inventory: none today |
| `negative-stock` (new) | Items sold before they were received, with their value | ERP, partner |
| `late-entries` (new) | Documents entered after their own date; information only | ERP, partner |
| `cost-coverage`, `valuation-anomalies`, `history-coverage`, `unitemized-value` | Missing costs, values that do not fit their quantity, gaps in the history | As before |

A difference gives **Differences found**. Missing evidence gives **Incomplete**. Only a company where every check passes is **Verified**. "Not applicable" is never shown as verified.

## Cost of sales and the ledger

`gl_inventory_cutovers` is empty in production: **every company is on the periodic basis**. Purchases are an expense and the ledger books no cost per sale. The cost of sales therefore comes from the sale documents and is proven against the stock that left, not against the ledger. The ledger check starts by itself for a company once it moves to perpetual inventory.

## Sales between the companies

A buyer counts as another company only with proof: the invoice's container is a container of that company, Hassan Trading passed it on to that company, or the customer has exactly the company's name.

| December 2026 | Invoices | Net sales | Gross profit |
|---|---:|---:|---:|
| Beirut Factory → Hassan Trading → Lubumbashi | 7 | 209,239.50 | 48,590.50 |
| Beirut Factory → Jnah | 1 | 11,363.00 | 3,174.00 |
| Beirut Factory → Online Retail | 1 | 720.00 | 230.00 |
| **Total** | **9** | **221,322.50** | **51,994.50** |

- This is 73% of the factory's sales and 12% of the combined gross profit of $417,753.44.
- The amounts stay in the total and are stated on the page. How much of these goods the buyer has sold on is not recorded, so the profit still inside the group cannot be worked out exactly.
- All 154 container trades between companies come from Hassan Trading. It has no sales in this report, so they are not counted twice.
- Six of the seven containers were still on the way on 31 December. Goods on the way are in no company's closing stock here, the same as in the existing stock reports.
- Other invoices to the customer "HASSAN DAKIK CLIENT" have no container that another company recorded, so they are treated as outside sales.

## Result per company, 1–31 December 2026

| Company | Status | Why |
|---|---|---|
| Beira | Verified | |
| Hassan Trading | Verified | No stock and no profit of its own |
| Lubumbashi | Differences found | Voucher 19962: cost $48.90 off on 15 lines; one item at −2 |
| GC | Differences found | Voucher 24512: cost $9.01 off |
| Beirut Factory | Differences found | Order 259: invoice $520 above its bales; 909 rows without a cost |
| Kinshasa | Incomplete | 2 rows without a cost; $682.90 of value that does not fit its quantity |
| Mali | Incomplete | One item at −1; $69.90 of value that does not fit its quantity |
| Zambia | Incomplete | One item at −1 |
| Jnah | Incomplete | 39 rows without a cost |
| German Goods | Incomplete | All 54 bales without a cost |
| Online Retail | Incomplete | No costs at all |

Quantities and values of opening, movements and closing agree for every item at every location of all ERP companies. Sales agree with the ledger everywhere except factory order 259.

Items with negative stock on 31 December:

| Company | Location | Item | Quantity | Value |
|---|---|---|---:|---:|
| Lubumbashi | Hadi 2 | GS20404 GS Ladies Skirt II 40 KGS | −2 | −160.89 |
| Mali | Mali Depot | HMD11255 HMD LADY WINTER SKIRT 40KG | −1 | −83.97 |
| Zambia | Lusaka Depot | HMD11063 HMD LADY TERIGAL PANT 40KG | −1 | −136.17 |

No sale, return or transfer dated in December was entered more than a day late. Edits, voids and reversals are already separate adjustment lines.

## What the report cannot certify

The report as a whole is **not fully verified**. It is verified for Beira and Hassan Trading. The others need the corrections above in the ERP, by someone who knows the goods:

1. Costs for the factory, German Goods, Jnah, Kinshasa and Online Retail stock without one.
2. A decision on factory order 259, Lubumbashi voucher 19962 and GC voucher 24512.
3. The receipts missing behind the three negative items.
