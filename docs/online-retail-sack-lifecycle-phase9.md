# Phase 9 · Online Retail sack profitability

Open **Sack Profitability** from Online Retail Inventory or Reports. In Sack Management, **View sack profitability** opens the selected receipt. Select sacks for comparison, group by supplier or bale type, or open a sack to see the contribution of each item and location. Location Inventory by Sack has a separate Excel download for the filtered stock list.

## What the figures mean

| Measure | Basis |
| --- | --- |
| Original cost | The receipt's booked USD amount. After applying an item or location filter, it is the portion carried by the matching pieces. |
| Sales revenue | Actual POS sales after discounts, returns and cancellations, excluding sales tax. |
| Cost of goods sold | The booked costs of the original pieces consumed by POS. A refund with a restock restores that cost. A refund for a damaged item retains the expense. |
| Realized gross profit | Sales revenue less cost of goods sold. |
| Gross margin | Realized gross profit divided by sales revenue. |
| Sell-through | Net pieces sold divided by original pieces. |
| Remaining quantity and cost | Unsold pieces still held, including separately identified pieces in transit. Ordinary stock sharing a barcode is excluded from the sack. |
| Lost quantity and cost | Stock written off or discarded. A damaged refund is already reflected in cost of goods sold. |

A $200 sack with 200 pieces, 120 of them sold at $5, reports $600 in revenue, $120 in cost of goods sold, $480 in gross profit, an 80% margin and 60% sell-through. The remaining 80 pieces carry $80 of inventory. Comparison percentages use the combined amounts and quantities. A zero denominator leaves the percentage blank.

## Filters and history

Import and offload dates select the receipts or pieces being compared. Sales figures reflect the lifetime of that selection through the report snapshot. Location filters use the current or last recorded location of the selected pieces. The price filter uses the selling price on the original item entry. The report also supports supplier, bale type, article code, category, item search, sack selection and remaining quantity.

Physically received sacks awaiting item submission show their original cost before piece counts are available. A previously received sack that was reversed can be opened from its receipt history. Historical original cost remains visible there. Active comparisons exclude reversed receipts. An invoice booked before its sack arrives enters the report on physical receipt.

External receipts can record a bale type and article code. Factory receipts use the original signed dispatch labels. Migration 0033 fills missing labels only when the existing Factory and Retail records prove the same physical bale and posting revision. Missing labels appear as **Unspecified**.

## Excel and access

The profitability workbook contains **Summary**, **Sacks**, **By supplier**, **By bale type** and **Items by location**. The independent Location Inventory workbook preserves the selected stock status, sack selection and product/location filters, including six-decimal stock values. Both files contain every matching page. Prices, costs, percentages and quantities are numeric Excel cells. Barcodes retain their original text.

The profitability report uses the active Retail company and its analytics, cost and profit permissions. Assigned-location readers see their location's contribution. Downloads require Excel export permission. Location Inventory retains its existing intake access rules. Each download uses a consistent database snapshot.

Focused local verification covers actual POS/refund accounting, original booked cents, Factory labels and migration replay, scoped report and export endpoints, workbook contents and UI interactions. Repository-wide CI and release verification are deferred to the final phase.
