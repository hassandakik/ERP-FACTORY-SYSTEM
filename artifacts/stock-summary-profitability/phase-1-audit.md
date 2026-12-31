# Stock Summary & Profitability — Phase 1 audit

**Source baseline:** main commit `83bb22d114eb0fc36c0c6245f5945f0d75dbc74f` (2026-12-31). **Scope:** existing report/source and production Render PostgreSQL read-only aggregates, 2026-12-01 through 2026-12-31 inclusive unless specified. Company context set explicitly for each tenant, and stock scope includes non-deleted locations, including inactive locations. Each SQL call used its own read-only transaction; this is a point-in-time investigation with separate reads, not a single certified snapshot. No production edits, CI, deployment or application changes. No PR opened. CI/preflight and exact candidate guard remain deferred by owner instruction to Phase 14; CLI repository checkout could not be obtained because HTTPS certificate validation failed. Source was fetched via authenticated GitHub connector at the pinned SHA.

## Decision and completion status

Source mapping, formula audit, read-only sample evidence, discrepancies and implementation acceptance criteria recorded. Phase 1 can hand off design and implementation to Phase 2. **Production accounting certification is open**, because existing source bases diverge and an independent historical voucher-level reconciliation cannot be certified from aggregates alone. No report value may claim "verified" solely from the arithmetic or quantity reconciliation. Continue the explicit open items below as prerequisites to report release, especially Phase 11. Do not change accounting to force agreement.

## Existing functionality and exact source references

All paths and symbols below were inspected at the pinned commit.

| Domain | Source of evidence and relevant files | Existing behavior and report requirement |
|---|---|---|
| ERP current stock | `shared/schema/inventory.ts` (inventory, stockItems, stockGroups); `server/services/inventory/stock-valuation/stockValuation.ts` (classifyRow, companyStockValuation, companyStockValuationAsOf); `shared/financialErpStockValue.ts` | Stored inventory.total_value is authoritative cost, average_rate is rate memory/display. Positive qty/value count as owned stock; negative shortage, zero-qty residue, wrong-sign value, deleted location and factory mirror exclusions must be explicit. Financial ERP valuation separately includes signed shortage. Preserve raw physical qty and separate reconciliation bridge. |
| Historical opening/closing | `server/services/helpers/inventoryHistoryHelpers.ts`; `calculateHistoricalLocationInventory.ts`, `collectLocationInventoryMovements.ts`, `inventoryHistoryHelpersExactMovementValue.ts` in the same helpers directory | calculateHistoricalInventoryByLocation seeds live inventory then reverses movements after cutoff; voucher day COALESCE(effective_date,voucher_date), historical offload date; prefer value_moved, fallback stored amount then quantity × rate. Handles supplier return lines plus dated evidence. Cutoff is inclusive end-of-day; opening = previous day close. Historical costs may lack evidence; never silently fill zero. |
| Canonical journal | `server/services/inventory/stockMovementIntegrityService.ts`, `databaseStockMovementAdapter.ts`, `canonicalStockMovementTables.ts`; `server/services/accounting/inventoryValuation.ts` | append-only canonical_stock_movements, idempotency by company and source, reversal links, source IDs. Phase3 baseline/cutoff replay uses quantity delta and unit cost; not complete pre-cutover and does not itself encode all exact value deltas. Use as corroboration/audit, not blindly UNION with business lines. |
| Existing stock summary | `server/routes/stock-summary/loadStockItemMonthOpening.ts`, `collectStockItemMonthMovementRows.ts`, `postedStock.ts`, `stockSummaryRoutes.ts` | old opening logic uses PO created date, adjustment raw sign and sales total_cost. PO import is not receipt. Do not reuse this opening logic for financial report. |
| Existing stock-in/sales | `server/services/reports/stockInSalesReportService.ts` getStockInRows/getSalesRows/getCreditAndDebitNoteRows/ getStockInSalesReport; `stockInSalesReportServiceGetAdjustmentRows.ts`, `stockInSalesReportServiceMetrics.ts`, `stockInSalesOutboundBreakdown.ts`, `stockInSalesReconciliation.ts` | Existing service calculates periods, not group-by-item event ledger. It sums sales_items.total_sales and total_cost, signs credit notes negative, omits internal transfers even for restricted location scope, uses voucher_date, and computes matches from quantity only (reconciliation line 90). Costs and closing can diverge. Reuse permissions and decimal conventions; correct omissions in new report. |
| Posted movement reader | `server/services/inventory-movement/readPostedStockMovements.ts` (~110–end), `receiptAmendmentMovementSql.ts` | Sales, offload, adjustments, note lines, transfers and dated receipt evidence with effective dates. Suppresses exact canceled linked receipt pairs and silent production/consumption; movement cost-only delta is separate. Does not directly include erp_supplier_return_lines unlike historical helper; transfer source only item source_location_id unlike legacy replay fallback. Do not use blind totals for financial stock. Silence means hidden in turnover but movement must affect bridge. |
| Inwards/offload/landed cost | `server/storage/containers-store/planContainerOffloadCosts.ts`, `receiveOffloadedStockAndDuties.ts`, `recordOffloadStockAndCharges.ts`; `server/services/containers/offload-lifecycle/offloadMovement.ts`, `reverseContainerOffloadLifecycleTx.ts` | ERP PO weighted unit material + allocated charges/bale (duties, office, transfer, transport, extra, container charges). Exact per-line rounding and actual stock relief/receipt saved in value_moved, which can differ from landed total_value when shortage is settled. Date from c.offload_date or offloaded_at; optional/deleted excluded. Reverse restores OTW and removes active offload; historical source identity and signed evidence avoid duplicating receipts/reversals. OTW separate until actual receipt. |
| Sales/POS | `server/services/pos/createPosSaleItemsAndRelieveStock.ts`, `deductSaleInventory.ts`, `postSaleAccounting.ts`, `saleAccountingLines.ts`, `server/services/accounting/perpetualInventory/saleCogs.ts` | Normal sale uses actual relieved stock value (qty × stored cost is legacy fallback); supplier partner uses separate cost treatment and ledger cash settlement; sales line total_sales is selling amount, total_cost commercial COGS, value_moved stock impact. Profit computed on posted line, ledger revenue independently reconciled after discounts/currency. Never use current rate to price historical sale. |
| Customer/supplier returns | `server/services/inventory/creditNoteInventory.ts`; `server/services/helpers/collectLocationInventoryMovements.ts` | Credit Note increases stock, reduces net sales and COGS if customer return; Debit Note decreases stock and classify business purpose, never assume supplier credit is sales revenue. credit_note_items.inventory_cost/value_moved distinct from refund total_value. Supplier return exact inventory_reduction_usd from erp_supplier_return_lines; linked receipt partial return and release use source events. |
| Transfers/adjustments | `server/services/inventory/conservedStockTransfer.ts`, `server/storage/stock-ops/applyStockTransferInventoryTx.ts`, `server/services/inventory/expectedInventoryReplay.ts`, `silentProductionService.ts`; `shared/schema/erp/stock-movements.ts` | Transfer source relief vs destination receipt can differ due to shortage settlement. Full company internal qty cancels; boundary-crossing location movements must be present, value-only charge and variance explicit. Use effective source per line with supported fallback and current posted revision; do not count old revisions or optional drafts. Production receives, consumption issues, Mixed sign determines direction. Silent activity impacts reconciliation only. |
| Factory production/valuation | `server/services/factory/costing-engine/containerLandedCost.ts`, `factoryStockState.ts`, `baleStatusPolicy.ts`, `productionBalanceOnTable.ts`, `factoryStockValueEvents.ts`, `factoryProfitabilityReports.ts`; `server/services/accounting/perpetualInventory/factoryValuation.ts` | Real factory book: remaining raw kg × USD landed cost/kg; open mix remaining kg × mix cost/kg, pending pressing cost; finished owned/reserved/lost and sold-not-invoiced bales at recorded cost. Factory mirror excluded. Factory landed cost allocates original base payable plus actual charges over received kg (shortage/overage changes rate, not payable). Factory profitability includes labor/overhead in specific report; separate book COGS and management profit basis. Factory invoice status and finalized date, customer order bale price_used and sale-cost evidence; exclude drafts. server/services/accounting/perpetualInventory/factoryInvoice.ts and factoryInvoicePosting.ts post finalized invoice receivable/revenue, USD bale COGS only after perpetual cutover, native invoice currency at booked historical rate. |
| Factory historical | `server/services/factory/netpositionhistoricalinventory/netPositionHistoricalInventory.ts`, `netPositionAsOf.ts`, `shared/schema/factory/row-history.ts` | Existing historical stock can use catalog pricing and flag HISTORICAL_STOCK_COST_EDITS_NOT_VERSIONED. Row history records effective and known date, baseline observed Nov 3. Pre-coverage snapshot, unversioned price edits, sold-not-invoiced and damaged/lost bales require warnings and explicit historical bridge. |
| Financial ledger | `server/services/accounting/perpetualInventory/reportBasis.ts`, `cutover.ts`, `erpInventoryAccountingAudit.ts`, `server/services/accounting/erpNetPositionStockSource.ts`, `server/services/reports/readNetProfitStatement.ts`, `server/services/inventory/stock-valuation/readNetProfitStockValues.ts` | Pre-cutover periodic accounting purchases expensed, no full Inventory/COGS journal per sale. Perpetual audit reconciles actual relieved stock, linked journals, stock asset and date when activated; supplier-partner basis distinct. Existing P&L uses canonical workbook and opening/closing stock. Only compare same basis/scope; periodic bridge rather than demand COGS account equals sales costs. ReadNetProfitStatement uses pinned repeatable-read read-only transaction. |
| Retail | `server/services/accounting/erpNetPositionStockSource.ts`, `server/services/pos/retailSaleCancellation.ts` and `returnRetailSale.ts` (both inspected) | Retail uses separate retail projection rather than ERP mirrored location stock. Source tables retail_variant_inventory, retail_stock_movements, retail_pos_sale_items, retail_pos_sales, retail_pos_return_items. Sale line unit_cost, line_total, tax, discount and restocked flag present. Cancellation restores original unit cost through nextAverageCost and records an explicit return/restock movement, accounting return route posts refund and restored cost. Exact source-level retail sack projection and purchase/write audit remains open. |

## Formula contract for phases 2–7

- Dimensions company, item ID, group ID, location ID, exact UOM, currency and posting day. Keep stable source identity (source type, source ID, line ID, leg ID, revision/reversal evidence) and signed quantity/value. Company/group totals derived from unrounded decimal rows; no mixed UOM/BL/kg or currency totals without explicit conversion basis. USD book values and historical FX from source, not display FX.
- Opening = end of prior business day. Closing physical qty = opening + gross receipts – gross stock issues with returns inwards; signed corrections and hidden/silent balance changes separate. Closing cost = opening carrying value + receipt carrying delta – issue carrying delta + value-only adjustments and signed hidden changes. Financial-stock bridge removes mirror/deleted/wrong-sign/zero-qty residuals and shows signed shortage as defined by the basis.
- Show inwards gross qty/value, avg incoming rate = corresponding value/qty; purchase/import OTW never inventory receipt. Outwards separate sales quantity, non-sale movements, sale amount, inventory issue value and historical commercial COGS. Gross profit = net commercial revenue – booked net COGS, percentage = GP/net revenue ×100 when denominator >0, otherwise N/A. Average selling price and profit per bale use net sale quantity, not transfer/consumption. Cost-only adjustments never create fictitious sale.
- Weighted balance rate = carrying value/positive stock qty; no invented value for nonpositive qty. Negative stock visible, signed provisional cost and open shortage layers explicit. Distinguish stock delta from COGS if variance, SP or return. No total profit from missing costs. Retain exact Decimal calculations until rendering, money cents and quantity precision per schema. Reconcile independently against same-scope inventory and ledger/revenue/periodic statements; rounding differences separately disclosed.
- Internal selected-scope transfers cancel stock qty on aggregate; location boundary shows one leg, both legs at location level, group consolidation eliminates intercompany trade only where linked identities prove it. Transfer charges/residuals separately bridged.
- Business date uses effective_date when present, not created_at; transaction history as-known date distinct. Backdated edits/reversals require invalidation and replay; report snapshots must be consistent and record source revision.

## Observed live evidence (read-only, December 2026)

Current raw ERP inventory, all non-deleted locations, NOT financial stock-in-hand:

| Company | Rows | Raw qty | Stored value | Zero-qty nonzero rows / signed residue | Negative rows | Positive qty nonpositive cost |
|---|---:|---:|---:|---:|---:|---:|
| 1 Lubumbashi | 4,372 | 42,784 | 3,713,947.74 | 20 / -0.26 | 1 | 0 |
| 7 Beira | 251 | 1,377 | 140,677.18 | 0 / 0 | 0 | 0 |
| 8 Kinshasa | 806 | 4,631 | 404,534.78 | 18 / 682.9 | 0 | 2 |
| 9 Mali | 904 | 6,175 | 552,743.03 | 1 / 69.9 | 1 | 0 |
| 10 GC | 184 | 1,767 | 155,083.19 | 3 / 159.96 | 0 | 0 |
| 12 Beirut Factory | 563 | 53,357 | 49,841,294.7 | 0 / 0 | 0 | 112 |
| 13 Hassan Trading | 0 | — | — | 0 / — | 0 | 0 |
| 17 Jnah | 269 | 2,075 | 120,274.07 | 3 / -1.53 | 0 | 1 |
| 19 Zambia | 595 | 1,795 | 130,130.09 | 0 / 0 | 1 | 0 |
| 22 Online Retail | 0 | — | — | 0 / — | 0 | 0 |
| 23 German Goods | 23 | 54 | 0 | 0 / 0 | 0 | 21 |

Factory rows are mirrors or other stock; never interpret raw ERP total as factory assets. Direct article-code match identified 551 Beirut mirror rows, 53,330 qty and 49,835,494.70 stored value. Exact production stock classification requires the factory valuation service. Retail ERP inventory is empty; separate retail table has 231 units, 230 positive rows with zero cost and total qty×average_cost zero; December completed 11 unit lines, 235 revenue and zero recorded cost. Display missing cost/uncertified profit, not 100% margin.

December posted sales before customer note adjustments (raw line basis, excluding deleted/optional):

| Company | Lines | Qty | Total sales | Total COGS | Sales – COGS | Sum(sales – COGS – stored profit) |
|---|---:|---:|---:|---:|---:|---:|
| Lubumbashi | 5412 | 11,806 | 1,557,375 | 1,275,126.94 | 282,248.06 | -0.49 |
| Beira | 160 | 244 | 40,065 | 34,629.38 | 5,435.62 | -0.05 |
| Kinshasa | 976 | 2,984 | 348,680 | 306,643.88 | 42,036.12 | -0.23 |
| Mali | 386 | 1,751 | 120,548.37 | 128,292.89 | -7,744.52 | -0.06 |
| GC | 130 | 393 | 38,890 | 32,913.67 | 5,976.33 | -0.03 |
| Jnah | 601 | 1,059 | 73,464 | 54,082.63 | 19,381.37 | -0.04 |
| Zambia | 373 | 593 | 64,619.94 | 53,579.65 | 11,040.29 | -0.16 |

- All observed December ERP sales line value_moved populated, no positive-qty sale lines with nonpositive cost in those companies. Stored profit rounding differs from aggregate recomputation (Lubumbashi -0.49; Kinshasa -0.23; Mali -0.06; Beira -0.05; GC -0.03; Jnah -0.04; Zambia -0.16). Need trace to individual lines and precision before declaring discrepancy.
- Credit Notes: Mali 2 qty / 261 refund / 226.40 stock value; Jnah 1 / 120 / 82.24; Zambia 4 / 609.09 / 509.02. Credit return revenue and cost reversal must use their own values, not today's sales rate.
- December transfer data: Lubumbashi 780 lines, 5,369 qty, line amount 523,463.85 vs moved 523,351.10; all observed transfer lines have source and moved values, applied flag true. Internal transfer cannot create sales. Other company details in JSON.
- Direct offloads: Lubumbashi 3,357 qty / landed line value 332,419.36 vs moved 332,425.28; Kinshasa 1,299 / 133,477.75 both; Jnah 268 / landed 15,335.55 vs moved 15,336.68. Existing report reads direct offload rows, but linked receipt evidence also exists (December settlement 24,647 qty / 2,404,430.03, hold -2,592 / -269,199.54, reversals -126 / -9,206.95, linked-periodic-original 670 / 70,573.50; not additive without identity matching).
- Silent production 105 qty / +1,190.90, consumption -15.1 / -1,897.95 in dated evidence; must bridge stock with no visible turnover as existing policy. Transfer charge capitalizations +4,974, corrections -1,002; POS-edit value-only +549.35; stock adjustment edit value-only -6,529.07. Avoid double counting current rewritten lines.
- Kinshasa exact group example: AJ raw 2,436 qty / 215,927.36 value, of which 392.98 zero-qty residue; counted positive 215,534.38. WH raw 20 qty / 2,496.09, 193.94 residue, counted 2,302.15. Current raw total 404,534.78, 682.90 signed zero-qty residue. Existing reconciliation quantity-only cannot detect these cost differences.
- Revenue ledger account checks: Lubumbashi SALES_REV 1,557,375 and Kinshasa 348,680, Beira 40,065 tie to December gross sale lines. Mali ledger 120,548.26 vs lines 120,548.37; Zambia 64,619.99 vs 64,619.94. Jnah sales revenue 73,464 ties gross. Credit-note ledger may split revenue/returns across accounts; inspect all entries by voucher before certifying. GC's SP cash/payable treatment is distinct. Selected journal types net debit minus credit = 0 per company/type where rows exist; aggregate net zero alone cannot certify individual vouchers. gl_inventory_cutovers returned no rows; source PERPETUAL_INVENTORY_POSTING_READY=false, so do not expect full sale COGS ledger journal. Phase3 valuation baselines (different concept) observed Sep 14 for existing companies and later dates for new ones. A raw direct ledger COGS vs sale cost mismatch is expected under periodic basis.
- Factory direct aggregate: finalized December 18 orders / 5,552 bales / merchandise 301,139.50 (ties FACTORY_BALE_SALES_INCOME); invoice grand total 345,711.58 includes charges. Loading/verified excluded from sales. Positive remaining raw rows 50 / 910,681 kg / USD carrying cost 538,328.245657 before display rounding, none missing cost. Separate statuses and all-mix raw totals below are diagnostic only, not an authoritative full factory stock value. Factory row history observed 2026-11-03 onward; historical factory COGS before that coverage unresolved. No factory POS December rows from diagnostic query.

## Gate and open acceptance checklist

| Gate | Phase 1 result / follow-up required |
|---|---|
| Source and formula map | Done for core ERP and factory; retail code-path audit and detailed intercompany/source document adapter classification required before enabling those modes. |
| Date boundary | Verify same item/location close D and open D+1 including posted effective date, offload date, prior-day and zero-activity periods. Include backdated edits and snapshot consistency. |
| Quantity and cost | Independently reconcile each item/company/location and sum to group/grand total against authoritative as-of stock valuation. Qty tolerance 0.0005 at 3dp, value tolerance 0.005 at cents before presentation; require both, no unallocated discrepancies hidden by nets. Display inventory bridge separately. |
| Inwards/outwards | Trace at least one posted example per source type with ID, qty, exact signed value, date, reversal status. Source coverage includes supplier returns, intercompany receipt amendments, partial returns, adjustments, silent, post-offload and transfers. Verify OTW and optional/deleted exclusion, same-day reversal/repost and nonzero cost-only impact. |
| Commercial profit | Tie gross invoice revenue and returns to matching accounting ledger accounts, COGS to actual booked lines or documented periodic bridge, discounts/FX/taxes and supplier partner exceptions per voucher; investigate Mali/Zambia revenue deltas and stored profit rounding. Require historical cost provenance; missing cost blocks certification for affected rows. |
| Negative stock | Verify shortage layer versus stock qty/value, receipt settles shortage and residual not duplicated. Show negative qty, provisional value and variance. |
| Factory/retail | Separate book cost from selling/cost-management KPI, avoid mirrors, verify raw, WIP and finished components as of date and finalized dispatch revenue/COGS. Retail zero cost and pre-history coverage are concrete blockers for certified profits. |
| Reporting/security | Filter through existing company/location and financial-field access; no mutation, no hidden profit leakage, no unauthorized rows, no mixed UOM total. Export matches exact same snapshot. |
| Reconciliation UI | Verified only when qty AND value AND sales/COGS on the applicable accounting basis agree and source coverage complete; distinguish incomplete, mismatch, and excluded basis. Click through source IDs. |
| Final | Phase 14 full CI/preflight, exact candidate guard, version note, translations, shared helpers, reviewable PR, release checks and deployment only with authorization. |

No live vouchers or ledger values were modified. Actual historical per-voucher tie-outs, factory historic cost completeness, retail source audit, and financial reconciliation are outstanding; this audit does not certify the new report or every historical amount.

## Reproduction

Production database was queried through the Render read-only connector. Company-specific queries use the ordinary transaction-local tenant context explicitly, e.g. `WITH scope AS MATERIALIZED (SELECT set_config('app.current_company_id','8',true) AS company) SELECT scope.company,x.* FROM scope CROSS JOIN LATERAL (SELECT count(*) FROM inventory WHERE company_id=scope.company::int) x`. An unscoped query fails tenant access. Each call is separately read-only. The detailed scoped inventory/sales/transfer/adjustment/return query follows; replace company ID with an authorized selected tenant and retain location and item scope. Do not run repair or startup routines.

```sql
WITH scope AS MATERIALIZED (SELECT set_config('app.current_company_id','1',true) AS company) SELECT scope.company, x.* FROM scope CROSS JOIN LATERAL (SELECT (SELECT json_build_object('rows',count(*),'qty',sum(i.quantity),'value',sum(i.total_value),'zero_qty_nonzero_value',count(*) FILTER(WHERE i.quantity=0 AND i.total_value<>0),'zero_qty_value',sum(i.total_value) FILTER(WHERE i.quantity=0),'negative_rows',count(*) FILTER(WHERE i.quantity<0),'nonpositive_cost',count(*) FILTER(WHERE i.quantity>0 AND i.total_value<=0)) FROM inventory i JOIN locations l ON l.id=i.location_id WHERE i.company_id=scope.company::int AND l.company_id=i.company_id AND l.deleted_at IS NULL) AS inventory,(SELECT json_agg(s) FROM (SELECT v.voucher_type,count(*) lines,sum(i.quantity) qty,sum(i.total_sales) sales,sum(i.total_cost) cogs,sum(i.profit) profit,sum(i.total_sales-i.total_cost-i.profit) profit_delta,count(*) FILTER(WHERE i.value_moved IS NULL) missing_moved,count(*) FILTER(WHERE i.quantity>0 AND i.total_cost<=0) nonpositive_cost FROM sales_items i JOIN vouchers v ON v.id=i.voucher_id WHERE v.company_id=scope.company::int AND NOT v.optional AND v.deleted_at IS NULL AND coalesce(v.effective_date,v.voucher_date) BETWEEN '2026-12-01' AND '2026-12-31' GROUP BY v.voucher_type) s) AS sales,(SELECT json_agg(t) FROM (SELECT count(*) lines,sum(i.quantity) qty,sum(i.total_amount) amount,sum(i.value_moved) moved,count(*) FILTER(WHERE i.source_location_id IS NULL) missing_source,count(*) FILTER(WHERE i.value_moved IS NULL) missing_moved,count(*) FILTER(WHERE NOT t.inventory_applied) unapplied FROM stock_transfer_items i JOIN stock_transfer_vouchers t ON t.id=i.transfer_id JOIN vouchers v ON v.id=t.voucher_id WHERE v.company_id=scope.company::int AND NOT v.optional AND v.deleted_at IS NULL AND coalesce(v.effective_date,v.voucher_date) BETWEEN '2026-12-01' AND '2026-12-31') t) AS transfers,(SELECT json_agg(a) FROM (SELECT a.adjustment_type,count(*) lines,sum(i.quantity) qty,sum(i.total_amount) amount,sum(i.value_moved) moved,count(*) FILTER(WHERE i.value_moved IS NULL) missing_moved FROM stock_adjustment_items i JOIN stock_adjustment_vouchers a ON a.id=i.adjustment_id JOIN vouchers v ON v.id=a.voucher_id WHERE v.company_id=scope.company::int AND NOT v.optional AND v.deleted_at IS NULL AND coalesce(v.effective_date,v.voucher_date) BETWEEN '2026-12-01' AND '2026-12-31' GROUP BY a.adjustment_type) a) AS adjustments,(SELECT json_agg(r) FROM (SELECT v.voucher_type,count(*) lines,sum(i.quantity) qty,sum(i.total_value) amount,sum(i.value_moved) moved,count(*) FILTER(WHERE i.value_moved IS NULL) missing_moved FROM credit_note_items i JOIN vouchers v ON v.id=i.voucher_id WHERE v.company_id=scope.company::int AND NOT v.optional AND v.deleted_at IS NULL AND coalesce(v.effective_date,v.voucher_date) BETWEEN '2026-12-01' AND '2026-12-31' GROUP BY v.voucher_type) r) AS returns) x
```

Diagnostic aggregate evidence (JSON, no detailed customer or worker information):

```json
{
  "scoped": [
    [
      1,
      {
        "adjustments": [
          {
            "adjustment_type": "Consumption",
            "amount": 183.23,
            "lines": 2,
            "missing_moved": 0,
            "moved": 183.23,
            "qty": -2
          },
          {
            "adjustment_type": "Mixed",
            "amount": 24017.01,
            "lines": 150,
            "missing_moved": 0,
            "moved": 24017.02,
            "qty": -36
          }
        ],
        "company": "1",
        "inventory": {
          "negative_rows": 1,
          "nonpositive_cost": 0,
          "qty": 42784,
          "rows": 4372,
          "value": 3713947.74,
          "zero_qty_nonzero_value": 20,
          "zero_qty_value": -0.26
        },
        "returns": null,
        "sales": [
          {
            "cogs": 1275126.94,
            "lines": 5412,
            "missing_moved": 0,
            "nonpositive_cost": 0,
            "profit": 282248.55,
            "profit_delta": -0.49,
            "qty": 11806,
            "sales": 1557375,
            "voucher_type": "Sales"
          }
        ],
        "transfers": [
          {
            "amount": 523463.85,
            "lines": 780,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": 523351.1,
            "qty": 5369,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      7,
      {
        "adjustments": null,
        "company": "7",
        "inventory": {
          "negative_rows": 0,
          "nonpositive_cost": 0,
          "qty": 1377,
          "rows": 251,
          "value": 140677.18,
          "zero_qty_nonzero_value": 0,
          "zero_qty_value": 0
        },
        "returns": null,
        "sales": [
          {
            "cogs": 34629.38,
            "lines": 160,
            "missing_moved": 0,
            "nonpositive_cost": 0,
            "profit": 5435.67,
            "profit_delta": -0.05,
            "qty": 244,
            "sales": 40065,
            "voucher_type": "Sales"
          }
        ],
        "transfers": [
          {
            "amount": null,
            "lines": 0,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": null,
            "qty": null,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      8,
      {
        "adjustments": [
          {
            "adjustment_type": "Consumption",
            "amount": 374.96,
            "lines": 3,
            "missing_moved": 0,
            "moved": 374.96,
            "qty": -3
          },
          {
            "adjustment_type": "Mixed",
            "amount": 1613.69,
            "lines": 12,
            "missing_moved": 0,
            "moved": 1613.68,
            "qty": -8
          }
        ],
        "company": "8",
        "inventory": {
          "negative_rows": 0,
          "nonpositive_cost": 2,
          "qty": 4631,
          "rows": 806,
          "value": 404534.78,
          "zero_qty_nonzero_value": 18,
          "zero_qty_value": 682.9
        },
        "returns": null,
        "sales": [
          {
            "cogs": 306643.88,
            "lines": 976,
            "missing_moved": 0,
            "nonpositive_cost": 0,
            "profit": 42036.35,
            "profit_delta": -0.23,
            "qty": 2984,
            "sales": 348680,
            "voucher_type": "Sales"
          }
        ],
        "transfers": [
          {
            "amount": 7010.78,
            "lines": 13,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": 7010.76,
            "qty": 54,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      9,
      {
        "adjustments": null,
        "company": "9",
        "inventory": {
          "negative_rows": 1,
          "nonpositive_cost": 0,
          "qty": 6175,
          "rows": 904,
          "value": 552743.03,
          "zero_qty_nonzero_value": 1,
          "zero_qty_value": 69.9
        },
        "returns": [
          {
            "amount": 261,
            "lines": 1,
            "missing_moved": 0,
            "moved": 226.4,
            "qty": 2,
            "voucher_type": "Credit Note"
          }
        ],
        "sales": [
          {
            "cogs": 128292.89,
            "lines": 386,
            "missing_moved": 0,
            "nonpositive_cost": 0,
            "profit": -7744.46,
            "profit_delta": -0.06,
            "qty": 1751,
            "sales": 120548.37,
            "voucher_type": "Sales"
          }
        ],
        "transfers": [
          {
            "amount": 127964.82,
            "lines": 244,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": 127964.72,
            "qty": 1745,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      10,
      {
        "adjustments": null,
        "company": "10",
        "inventory": {
          "negative_rows": 0,
          "nonpositive_cost": 0,
          "qty": 1767,
          "rows": 184,
          "value": 155083.19,
          "zero_qty_nonzero_value": 3,
          "zero_qty_value": 159.96
        },
        "returns": null,
        "sales": [
          {
            "cogs": 32913.67,
            "lines": 130,
            "missing_moved": 0,
            "nonpositive_cost": 0,
            "profit": 5976.36,
            "profit_delta": -0.03,
            "qty": 393,
            "sales": 38890,
            "voucher_type": "Sales"
          }
        ],
        "transfers": [
          {
            "amount": 10591.44,
            "lines": 8,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": 10591.29,
            "qty": 178,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      12,
      {
        "adjustments": null,
        "company": "12",
        "inventory": {
          "negative_rows": 0,
          "nonpositive_cost": 112,
          "qty": 53357,
          "rows": 563,
          "value": 49841294.7,
          "zero_qty_nonzero_value": 0,
          "zero_qty_value": 0
        },
        "returns": null,
        "sales": null,
        "transfers": [
          {
            "amount": null,
            "lines": 0,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": null,
            "qty": null,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      13,
      {
        "adjustments": null,
        "company": "13",
        "inventory": {
          "negative_rows": 0,
          "nonpositive_cost": 0,
          "qty": null,
          "rows": 0,
          "value": null,
          "zero_qty_nonzero_value": 0,
          "zero_qty_value": null
        },
        "returns": null,
        "sales": null,
        "transfers": [
          {
            "amount": null,
            "lines": 0,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": null,
            "qty": null,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      17,
      {
        "adjustments": [
          {
            "adjustment_type": "Mixed",
            "amount": 772.21,
            "lines": 4,
            "missing_moved": 0,
            "moved": 772.21,
            "qty": 5
          }
        ],
        "company": "17",
        "inventory": {
          "negative_rows": 0,
          "nonpositive_cost": 1,
          "qty": 2075,
          "rows": 269,
          "value": 120274.07,
          "zero_qty_nonzero_value": 3,
          "zero_qty_value": -1.53
        },
        "returns": [
          {
            "amount": 120,
            "lines": 1,
            "missing_moved": 0,
            "moved": 82.24,
            "qty": 1,
            "voucher_type": "Credit Note"
          }
        ],
        "sales": [
          {
            "cogs": 54082.63,
            "lines": 601,
            "missing_moved": 0,
            "nonpositive_cost": 0,
            "profit": 19381.41,
            "profit_delta": -0.04,
            "qty": 1059,
            "sales": 73464,
            "voucher_type": "Sales"
          }
        ],
        "transfers": [
          {
            "amount": null,
            "lines": 0,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": null,
            "qty": null,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      19,
      {
        "adjustments": null,
        "company": "19",
        "inventory": {
          "negative_rows": 1,
          "nonpositive_cost": 0,
          "qty": 1795,
          "rows": 595,
          "value": 130130.09,
          "zero_qty_nonzero_value": 0,
          "zero_qty_value": 0
        },
        "returns": [
          {
            "amount": 609.09,
            "lines": 3,
            "missing_moved": 0,
            "moved": 509.02,
            "qty": 4,
            "voucher_type": "Credit Note"
          }
        ],
        "sales": [
          {
            "cogs": 53579.65,
            "lines": 373,
            "missing_moved": 0,
            "nonpositive_cost": 0,
            "profit": 11040.45,
            "profit_delta": -0.16,
            "qty": 593,
            "sales": 64619.94,
            "voucher_type": "Sales"
          }
        ],
        "transfers": [
          {
            "amount": 52004.59,
            "lines": 152,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": 52004.56,
            "qty": 626,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      22,
      {
        "adjustments": null,
        "company": "22",
        "inventory": {
          "negative_rows": 0,
          "nonpositive_cost": 0,
          "qty": null,
          "rows": 0,
          "value": null,
          "zero_qty_nonzero_value": 0,
          "zero_qty_value": null
        },
        "returns": null,
        "sales": null,
        "transfers": [
          {
            "amount": null,
            "lines": 0,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": null,
            "qty": null,
            "unapplied": 0
          }
        ]
      }
    ],
    [
      23,
      {
        "adjustments": null,
        "company": "23",
        "inventory": {
          "negative_rows": 0,
          "nonpositive_cost": 21,
          "qty": 54,
          "rows": 23,
          "value": 0,
          "zero_qty_nonzero_value": 0,
          "zero_qty_value": 0
        },
        "returns": null,
        "sales": null,
        "transfers": [
          {
            "amount": null,
            "lines": 0,
            "missing_moved": 0,
            "missing_source": 0,
            "moved": null,
            "qty": null,
            "unapplied": 0
          }
        ]
      }
    ]
  ],
  "ledger": [
    [
      1,
      {
        "accounts": [
          {
            "account_type": "Direct Expense",
            "code": "COGS",
            "name": "Cost of Goods Sold",
            "net_credit": 130.01
          },
          {
            "account_type": "Asset",
            "code": "INVENTORY",
            "name": "Inventory",
            "net_credit": -695.01
          },
          {
            "account_type": "Income",
            "code": "SALES_REV",
            "name": "Sales Revenue",
            "net_credit": 1557375
          }
        ],
        "company": "1",
        "date_differences": 0,
        "journal": [
          {
            "net_debit": 0,
            "voucher_type": "Purchase",
            "vouchers": 113
          },
          {
            "net_debit": 0,
            "voucher_type": "Sales",
            "vouchers": 157
          },
          {
            "net_debit": 0,
            "voucher_type": "Stock Transfer",
            "vouchers": 4
          }
        ],
        "negative_layers": 24
      }
    ],
    [
      7,
      {
        "accounts": [
          {
            "account_type": "Income",
            "code": "SALES_REV",
            "name": "Sales Revenue",
            "net_credit": 40065
          }
        ],
        "company": "7",
        "date_differences": 0,
        "journal": [
          {
            "net_debit": 0,
            "voucher_type": "Purchase",
            "vouchers": 2
          },
          {
            "net_debit": 0,
            "voucher_type": "Sales",
            "vouchers": 22
          }
        ],
        "negative_layers": 0
      }
    ],
    [
      8,
      {
        "accounts": [
          {
            "account_type": "Income",
            "code": "SALES_REV",
            "name": "Sales Revenue",
            "net_credit": 348680
          }
        ],
        "company": "8",
        "date_differences": 0,
        "journal": [
          {
            "net_debit": 0,
            "voucher_type": "Purchase",
            "vouchers": 20
          },
          {
            "net_debit": 0,
            "voucher_type": "Sales",
            "vouchers": 51
          }
        ],
        "negative_layers": 26
      }
    ],
    [
      9,
      {
        "accounts": [
          {
            "account_type": "Expense",
            "code": "COGS",
            "name": "Cost of Goods Sold",
            "net_credit": 305.98
          },
          {
            "account_type": "Asset",
            "code": "INVENTORY",
            "name": "Inventory",
            "net_credit": -2717.38
          },
          {
            "account_type": "Income",
            "code": "SALES-RETURNS",
            "name": "Sales Returns & Allowances",
            "net_credit": -34.6
          },
          {
            "account_type": "Income",
            "code": "SALES_REV",
            "name": "Sales Revenue",
            "net_credit": 120548.26
          }
        ],
        "company": "9",
        "date_differences": 0,
        "journal": [
          {
            "net_debit": 0,
            "voucher_type": "Credit Note",
            "vouchers": 1
          },
          {
            "net_debit": 0,
            "voucher_type": "Purchase",
            "vouchers": 10
          },
          {
            "net_debit": 0,
            "voucher_type": "Sales",
            "vouchers": 27
          }
        ],
        "negative_layers": 2
      }
    ],
    [
      10,
      {
        "accounts": [
          {
            "account_type": "Liability",
            "code": "SP-PAY",
            "name": "GC Sales Cash",
            "net_credit": -6910
          }
        ],
        "company": "10",
        "date_differences": 0,
        "journal": [
          {
            "net_debit": 0,
            "voucher_type": "Sales",
            "vouchers": 30
          }
        ],
        "negative_layers": 10
      }
    ],
    [
      12,
      {
        "accounts": [
          {
            "account_type": "Income",
            "code": "FACTORY_BALE_SALES_INCOME",
            "name": "Factory Bale Sales Income",
            "net_credit": 301139.5
          }
        ],
        "company": "12",
        "date_differences": 0,
        "journal": null,
        "negative_layers": 0
      }
    ],
    [
      13,
      {
        "accounts": [
          {
            "account_type": "Expense",
            "code": "COGS",
            "name": "Cost of goods sold — centralized container trading",
            "net_credit": 0
          },
          {
            "account_type": "Expense",
            "code": "IC-COGS-17",
            "name": "Intercompany Cost of Goods Sold - JNAH",
            "net_credit": 0
          },
          {
            "account_type": "Income",
            "code": "IC-SALES-17",
            "name": "Intercompany Sales - JNAH",
            "net_credit": 0
          },
          {
            "account_type": "Income",
            "code": "SALES",
            "name": "Sales — centralized container trading",
            "net_credit": 0
          }
        ],
        "company": "13",
        "date_differences": 0,
        "journal": [
          {
            "net_debit": 0,
            "voucher_type": "Purchase",
            "vouchers": 153
          },
          {
            "net_debit": 0,
            "voucher_type": "Sales",
            "vouchers": 122
          }
        ],
        "negative_layers": 0
      }
    ],
    [
      17,
      {
        "accounts": [
          {
            "account_type": "Direct Expense",
            "code": "COGS",
            "name": "Cost of Goods Sold",
            "net_credit": -6.12
          },
          {
            "account_type": "Asset",
            "code": "INVENTORY",
            "name": "Inventory",
            "net_credit": -38606.82
          },
          {
            "account_type": "Income",
            "code": "SALES",
            "name": "Sales Revenue",
            "net_credit": 73464
          },
          {
            "account_type": "Income",
            "code": "SALES-RETURNS",
            "name": "Sales Returns & Allowances",
            "net_credit": -37.76
          }
        ],
        "company": "17",
        "date_differences": 0,
        "journal": [
          {
            "net_debit": 0,
            "voucher_type": "Credit Note",
            "vouchers": 1
          },
          {
            "net_debit": 0,
            "voucher_type": "Purchase",
            "vouchers": 12
          },
          {
            "net_debit": 0,
            "voucher_type": "Sales",
            "vouchers": 26
          }
        ],
        "negative_layers": 0
      }
    ],
    [
      19,
      {
        "accounts": [
          {
            "account_type": "Asset",
            "code": "INVENTORY",
            "name": "Inventory",
            "net_credit": -509.02
          },
          {
            "account_type": "Income",
            "code": "SALES",
            "name": "Sales Revenue",
            "net_credit": 64619.99
          },
          {
            "account_type": "Income",
            "code": "SALES-RETURNS",
            "name": "Sales Returns & Allowances",
            "net_credit": -100.07
          }
        ],
        "company": "19",
        "date_differences": 0,
        "journal": [
          {
            "net_debit": 0,
            "voucher_type": "Credit Note",
            "vouchers": 3
          },
          {
            "net_debit": 0,
            "voucher_type": "Purchase",
            "vouchers": 5
          },
          {
            "net_debit": 0,
            "voucher_type": "Sales",
            "vouchers": 50
          }
        ],
        "negative_layers": 1
      }
    ],
    [
      22,
      {
        "accounts": [
          {
            "account_type": "Income",
            "code": "RETAIL-SALES",
            "name": "Retail Sales Revenue",
            "net_credit": 235
          }
        ],
        "company": "22",
        "date_differences": 0,
        "journal": null,
        "negative_layers": 0
      }
    ],
    [
      23,
      {
        "accounts": null,
        "company": "23",
        "date_differences": 0,
        "journal": null,
        "negative_layers": 0
      }
    ]
  ],
  "offloads": [
    {
      "company_id": 1,
      "lines": 477,
      "missing_value_moved": 0,
      "moved_value": 332425.28,
      "offloads": 5,
      "qty": 3357,
      "value": 332419.36
    },
    {
      "company_id": 8,
      "lines": 138,
      "missing_value_moved": 0,
      "moved_value": 133477.75,
      "offloads": 2,
      "qty": 1299,
      "value": 133477.75
    },
    {
      "company_id": 17,
      "lines": 86,
      "missing_value_moved": 0,
      "moved_value": 15336.68,
      "offloads": 3,
      "qty": 268,
      "value": 15335.55
    }
  ],
  "evidenceByType": [
    {
      "qty": 5,
      "rows": 5,
      "source_type": "ic-return-reopen",
      "value": 561.59
    },
    {
      "qty": -2592,
      "rows": 2274,
      "source_type": "intercompany-periodic-stock-hold",
      "value": -269199.54
    },
    {
      "qty": 24647,
      "rows": 3831,
      "source_type": "intercompany-receipt-settlement",
      "value": 2404430.03
    },
    {
      "qty": -126,
      "rows": 58,
      "source_type": "intercompany-receipt-settlement-reversal",
      "value": -9206.95
    },
    {
      "qty": 670,
      "rows": 110,
      "source_type": "linked-periodic-original",
      "value": 70573.5
    },
    {
      "qty": -5,
      "rows": 5,
      "source_type": "linked-receipt-partial-return",
      "value": -561.59
    },
    {
      "qty": null,
      "rows": 3,
      "source_type": "optional-toggle",
      "value": 558.88
    },
    {
      "qty": null,
      "rows": 37,
      "source_type": "pos-edit",
      "value": 549.35
    },
    {
      "qty": -15.1,
      "rows": 13,
      "source_type": "silent-consumption",
      "value": -1897.95
    },
    {
      "qty": 105,
      "rows": 48,
      "source_type": "silent-production",
      "value": 1190.9
    },
    {
      "qty": null,
      "rows": 1,
      "source_type": "stock-adjustment-delete",
      "value": 117.47
    },
    {
      "qty": null,
      "rows": 21,
      "source_type": "stock-adjustment-edit",
      "value": -6529.07
    },
    {
      "qty": null,
      "rows": 3,
      "source_type": "stock-transfer",
      "value": -190.43
    },
    {
      "qty": 0,
      "rows": 130,
      "source_type": "stock-transfer-before-optional",
      "value": 0
    },
    {
      "qty": 0,
      "rows": 184,
      "source_type": "stock-transfer-order-charge-correction",
      "value": -1002
    },
    {
      "qty": 0,
      "rows": 313,
      "source_type": "stock-transfer-order-charges",
      "value": 4974
    },
    {
      "qty": null,
      "rows": 4,
      "source_type": "voucher-delete",
      "value": 6534.23
    }
  ],
  "valuationCutovers": [
    {
      "baseline_rows": 3865,
      "company_id": 1,
      "created_at": "2026-09-14T10:03:26.308554Z",
      "movement_cutoff_id": 35664
    },
    {
      "baseline_rows": 98,
      "company_id": 7,
      "created_at": "2026-09-14T10:03:26.567088Z",
      "movement_cutoff_id": 34827
    },
    {
      "baseline_rows": 775,
      "company_id": 8,
      "created_at": "2026-09-14T10:03:26.575527Z",
      "movement_cutoff_id": 35638
    },
    {
      "baseline_rows": 362,
      "company_id": 9,
      "created_at": "2026-09-14T10:03:26.605286Z",
      "movement_cutoff_id": 34824
    },
    {
      "baseline_rows": 151,
      "company_id": 10,
      "created_at": "2026-09-14T10:03:26.659887Z",
      "movement_cutoff_id": 34601
    },
    {
      "baseline_rows": 417,
      "company_id": 12,
      "created_at": "2026-09-14T10:03:26.670554Z",
      "movement_cutoff_id": 35771
    },
    {
      "baseline_rows": 0,
      "company_id": 13,
      "created_at": "2026-09-14T10:03:26.69095Z",
      "movement_cutoff_id": 0
    },
    {
      "baseline_rows": 179,
      "company_id": 17,
      "created_at": "2026-09-14T10:03:26.696201Z",
      "movement_cutoff_id": 34818
    },
    {
      "baseline_rows": 0,
      "company_id": 19,
      "created_at": "2026-09-22T12:35:00.561043Z",
      "movement_cutoff_id": 0
    },
    {
      "baseline_rows": 0,
      "company_id": 22,
      "created_at": "2026-11-27T11:05:20.833293Z",
      "movement_cutoff_id": 0
    },
    {
      "baseline_rows": 0,
      "company_id": 23,
      "created_at": "2026-12-17T08:50:59.491713Z",
      "movement_cutoff_id": 0
    }
  ],
  "glCutovers": [],
  "factoryMirror": [
    {
      "company": "12",
      "qty": 53330,
      "rows": 551,
      "value": 49835494.7
    }
  ],
  "factoryRawUsd": [
    {
      "missing_cost": 0,
      "remaining_kg": 910681,
      "rows": 50,
      "usd_value": 538328.245657
    }
  ],
  "factoryHistory": [
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:01.275465Z",
      "last_record": "2026-12-31T08:39:38.113103Z",
      "rows": 385,
      "table_name": "customer_order_charges"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.691207Z",
      "last_record": "2026-12-31T07:57:14.682882Z",
      "rows": 186,
      "table_name": "factory_container_receipts"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.681303Z",
      "last_record": "2026-12-18T07:45:55.524617Z",
      "rows": 3,
      "table_name": "factory_container_other_charges"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:07:56.597078Z",
      "last_record": "2026-12-31T12:08:43.341565Z",
      "rows": 76942,
      "table_name": "customer_order_bales"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.74409Z",
      "last_record": "2026-12-30T14:36:20.254611Z",
      "rows": 408,
      "table_name": "factory_mix_batches"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.712926Z",
      "last_record": "2026-12-31T07:57:14.678339Z",
      "rows": 533,
      "table_name": "factory_raw_stock"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.391441Z",
      "last_record": "2026-12-31T09:37:30.129949Z",
      "rows": 1294,
      "table_name": "factory_bale_products"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:07:56.579028Z",
      "last_record": "2026-12-31T12:08:43.352459Z",
      "rows": 22321,
      "table_name": "customer_orders"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.889807Z",
      "last_record": "2026-12-23T07:26:47.340567Z",
      "rows": 8,
      "table_name": "factory_advance_repayments"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.730143Z",
      "last_record": "2026-12-31T07:57:14.672027Z",
      "rows": 138,
      "table_name": "factory_suppliers"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:09.035214Z",
      "last_record": "2026-12-31T09:13:29.444227Z",
      "rows": 89,
      "table_name": "property_payments"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.981868Z",
      "last_record": "2026-12-31T08:58:15.528172Z",
      "rows": 25,
      "table_name": "property_units"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.767421Z",
      "last_record": "2026-12-30T14:36:20.273072Z",
      "rows": 1451,
      "table_name": "factory_mix_batch_sources"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.864233Z",
      "last_record": "2026-12-31T09:33:32.162922Z",
      "rows": 893,
      "table_name": "factory_worker_advances"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.581932Z",
      "last_record": "2026-12-31T08:10:15.159105Z",
      "rows": 506,
      "table_name": "factory_containers"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.899472Z",
      "last_record": "2026-12-31T09:33:32.157064Z",
      "rows": 1019,
      "table_name": "factory_payrolls"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:09.07645Z",
      "last_record": "2026-12-31T09:33:31.920965Z",
      "rows": 636,
      "table_name": "ledger_accounts"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:08.993948Z",
      "last_record": "2026-12-31T09:13:29.141438Z",
      "rows": 25,
      "table_name": "property_contracts"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:09.009166Z",
      "last_record": "2026-12-31T09:35:00.808771Z",
      "rows": 137,
      "table_name": "property_monthly_ledger"
    },
    {
      "company": "12",
      "first_record": "2026-11-03T13:08:01.298312Z",
      "last_record": "2026-12-31T12:08:43.292911Z",
      "rows": 88484,
      "table_name": "factory_bales"
    }
  ],
  "factory": {
    "factory": [
      {
        "cost": 60,
        "qty": 1,
        "rows": 1,
        "status": "AVAILABLE",
        "weight_kg": 25
      },
      {
        "cost": 15989,
        "qty": 2077,
        "rows": 2077,
        "status": "DELETED",
        "weight_kg": 127137
      },
      {
        "cost": 0,
        "qty": 458,
        "rows": 458,
        "status": "DISPATCHED",
        "weight_kg": 204916.1
      },
      {
        "cost": 191926,
        "qty": 4909,
        "rows": 4909,
        "status": "IN_STOCK",
        "weight_kg": 216004
      },
      {
        "cost": 5922,
        "qty": 144,
        "rows": 144,
        "status": "LOST",
        "weight_kg": 5920
      },
      {
        "cost": 0,
        "qty": 1,
        "rows": 1,
        "status": "REPACKED",
        "weight_kg": 40
      },
      {
        "cost": 18611,
        "qty": 549,
        "rows": 549,
        "status": "RESERVED_FOR_ORDER",
        "weight_kg": 22104
      },
      {
        "cost": 3759253.428,
        "qty": 48205,
        "rows": 48205,
        "status": "SOLD",
        "weight_kg": 2231334.8
      }
    ],
    "raw": [
      {
        "received_kg": 3617452.995,
        "remaining_cost": 515919.904239,
        "rows": 187,
        "used_kg": 2732674.995
      }
    ],
    "mix": [
      {
        "cost": 1757407.6280196,
        "rows": 263,
        "total_kg": 2743399.995,
        "used_kg": 2615385.995
      }
    ]
  },
  "retail": [
    {
      "company": "22",
      "inventory": {
        "inventory_cost": 0,
        "qty": 231,
        "rows": 271,
        "unvalued": 230
      },
      "movements": [
        {
          "movement_type": "adjustment",
          "qty": 216,
          "rows": 216
        },
        {
          "movement_type": "sale",
          "qty": -11,
          "rows": 11
        },
        {
          "movement_type": "transfer_in",
          "qty": 21,
          "rows": 21
        },
        {
          "movement_type": "transfer_out",
          "qty": -21,
          "rows": 21
        }
      ],
      "sales": [
        {
          "cogs": 0,
          "line_total": 235,
          "lines": 11,
          "qty": 11,
          "status": "completed",
          "tax": 0
        }
      ]
    }
  ],
  "factorySales": [
    {
      "bales": 0,
      "grand_total": 0,
      "merchandise": 0,
      "orders": 2,
      "status": "CANCELLED"
    },
    {
      "bales": 5552,
      "grand_total": 345711.58,
      "merchandise": 301139.5,
      "orders": 18,
      "status": "FINALIZED"
    },
    {
      "bales": 1294,
      "grand_total": 64075,
      "merchandise": 64075,
      "orders": 5,
      "status": "LOADING"
    },
    {
      "bales": 133,
      "grand_total": 2090,
      "merchandise": 0,
      "orders": 1,
      "status": "VERIFIED"
    }
  ],
  "factoryPOS": [],
  "kinshasaGroups": [
    {
      "code": "3AP",
      "company": "8",
      "counted_positive": 53546.47,
      "name": "3AP",
      "qty": 568,
      "raw_value": 53642.31,
      "rows": 137,
      "zero_qty_residue": 95.84
    },
    {
      "code": "AJ",
      "company": "8",
      "counted_positive": 215534.38,
      "name": "AJ",
      "qty": 2436,
      "raw_value": 215927.36,
      "rows": 200,
      "zero_qty_residue": 392.98
    },
    {
      "code": "GCC",
      "company": "8",
      "counted_positive": null,
      "name": "GCC",
      "qty": 0,
      "raw_value": 0,
      "rows": 1,
      "zero_qty_residue": 0
    },
    {
      "code": "GS",
      "company": "8",
      "counted_positive": 80024.46,
      "name": "GS",
      "qty": 928,
      "raw_value": 80024.65,
      "rows": 152,
      "zero_qty_residue": 0.19
    },
    {
      "code": "HS",
      "company": "8",
      "counted_positive": 5257.44,
      "name": "HS",
      "qty": 51,
      "raw_value": 5257.44,
      "rows": 1,
      "zero_qty_residue": null
    },
    {
      "code": "RV",
      "company": "8",
      "counted_positive": 44662.04,
      "name": "RV",
      "qty": 611,
      "raw_value": 44662.04,
      "rows": 77,
      "zero_qty_residue": 0
    },
    {
      "code": "SH",
      "company": "8",
      "counted_positive": 2524.94,
      "name": "SH",
      "qty": 17,
      "raw_value": 2524.91,
      "rows": 153,
      "zero_qty_residue": -0.03
    },
    {
      "code": "UN",
      "company": "8",
      "counted_positive": null,
      "name": "UN",
      "qty": 0,
      "raw_value": -0.02,
      "rows": 6,
      "zero_qty_residue": -0.02
    },
    {
      "code": "WH",
      "company": "8",
      "counted_positive": 2302.15,
      "name": "WH",
      "qty": 20,
      "raw_value": 2496.09,
      "rows": 79,
      "zero_qty_residue": 193.94
    }
  ]
}
```
