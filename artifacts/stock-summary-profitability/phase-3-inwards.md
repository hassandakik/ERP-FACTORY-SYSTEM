# Phase 3 — Inward stock movements

Baseline: isolated Phase 2 commit `03af358c2737cac245851d40316060f35d06e2af`. No merge, deployment, CI, database writes or live accounting changes.

## Implementation

- `server/services/reports/stock-summary-profitability/inwardsMovementSql.ts`: inclusive effective posting dates, active offloads and posted vouchers, exact stock carrying value, source/line identity, both location transfer legs (including legacy source fallback), production, mixed adjustments, notes, sales, supplier returns and signed dated evidence. Negative movements are retained for Phase 4; no recognition of sales revenue in this phase.
- `inwardsMath.ts`: Decimal gross receipt quantity/value and value ÷ quantity by location, item and category; quantity totals by UOM, no mixing BL and KG. Cost-only corrections, silent production/consumption, holds/restores, transfer revisions and receipt amendments remain a signed bridge; no gross receipt inflation. Fallback, negative/zero cost and unknown source/UOM warn rather than certify.
- `readInwards.ts`: same tenant/date/authorized-location scope and factory mirror policy as Phase 2. Current group metadata; filtered nonallocatable evidence is explicitly excluded. Read-only repeatable-read wrapper; no route yet. Unsupported factory/factory_v2/retail historical subledgers fail closed.
- `server/services/inventory/stock-valuation/readLegacyLinkedReceiptMovementsAfter.ts`: adds optional upper date and stable source line/day without altering existing callers' historical semantics. Reuses canonical movement, audit event, reversal and dated-evidence exclusion checks; no double count of original linked receipt.
- `tests/stock-summary-profitability-inwards.test.ts`: focused unit tests; CI deferred by owner until Phase 14.

## Formula and cost basis

Inward quantity = sum of positively signed visible receipt events. Carrying value = sum of corresponding exact `value_moved` or signed `inventory_value_movements.value_delta`. Legacy fallback is stored total, then quantity × recorded rate, never current inventory rate. Posted value may differ from declared landed value due to shortage settlement. Offloading includes duties/transport and other capitalized charges already in the saved landed line and actual value moved; adding charges again would duplicate them. Dated later charges stay in the bridge. Customer return stock cost is independent of refund. Internal transfer arrivals are gross location receipts; matching source issues cancel at full-company scope, and external receipts must be displayed separately from transfers in the final report. PO/import alone is not a physical receipt; OTW excluded, with OTW valuation/report column a separate source. No current PO without container found in tested company scopes; no separate local purchase intake source established by this audit. Local purchase received via offload/posted adjustment/evidence follows the recorded movement rather than a purchase-date assumption.

A proven same-day permanent receipt void is marked as bridge on both sides only if source receipt, location, item, effective date, audit event and exact summed quantity/value match, with original + reversal/hold present. Git basis requires exactly two lines. Periodic basis requires explicit same-day-void audit mode. Keep zero-net evidence for drill-down; incomplete reversals/holds remain visible in signed bridge, not silently discarded. This uses the existing movement reader cancellation policy. Unrecognized positive non-correction evidence is classified as other-receipt with warning. Raw signed events are retained for Phase 4/closing reconciliation.

## Read-only verification — December 1–31 2026

Production Render PostgreSQL; tenant scope explicitly set for each query, all eligible non-deleted locations. Executed the actual SQL template with literal parameters and equivalent SQL positive classification, checked joined stock item UOM, and independently executed the shared legacy query with date bounds. No repository code deployed. Separate read-only transactions, not a single locked ledger snapshot. The below represent gross receipt events (including internal transfers), after proved same-day voids, before any specialized adapters and independent accounting reconciliation. All observed receipt rows use saved movement costs; all reported quantities below BL. No claim of certified report totals.

| Company ID | Inwards BL | Carrying value USD | Movement lines | Fallback lines |
|---|---:|---:|---:|---:|
| 1 | 28,201 | 2,807,058.63 | 4167 | 0 |
| 7 | 0 | 0.00 | 0 | 0 |
| 8 | 1,998 | 206,872.21 | 228 | 0 |
| 9 | 4,299 | 331,343.28 | 708 | 0 |
| 10 | 178 | 10,591.29 | 8 | 0 |
| 13 | 0 | 0.00 | 0 | 0 |
| 17 | 932 | 54,360.49 | 344 | 0 |
| 19 | 630 | 52,513.58 | 155 | 0 |

Direct offload comparison against Phase 1 source aggregate: Lubumbashi 3,357 BL / $332,425.28 saved vs $332,419.36 declared; Kinshasa 1,299 / $133,477.75 both; Jnah 268 / $15,336.68 saved vs $15,335.55 declared. Lubumbashi gross transfer receipt 5,369 / $523,351.10 vs $523,463.85 declared. Both transfer legs retained. Mali returned stock 2 BL / $226.40 (refund $261); Jnah 1 / $82.24 (refund $120); Zambia 4 / $509.02 (refund $609.09). Mali legacy receipt 603 BL / $51,485.38 across 114 rows, no duplicate dated receipt evidence by canonical query. No overlap found between active direct offload and destination linked-receipt PO in tested December scopes.

Correction evidence: Lubumbashi transfer-before-optional and transfer-order-charge-correction each includes 394 positive BL / $40,801.45 paired with negative legs; neither is a fresh receipt. Direct charge evidence +$4,974 and correction -$1,002 net value only. Verified canceled original receipt totals removed from gross: Lubumbashi 1,953 BL / $203,732.29; Kinshasa 639 BL / $65,467.25; Jnah 126 BL / $9,206.95; mapped void evidence net zero. Silent changes not counted in turnover but retained for stock bridge. Other source lines must be reviewed by Phase 11 rather than silently converted into COGS or profit.

## Acceptance and carry-forward

- ERP period reader and receipt arithmetic implemented, source-identifiable, no optional/deleted source lines, no PO-date receipts, no duplicate linked original, signed bridges and UOM totals.
- 10 focused local tests passed (Vitest 3.2.4, temporary scratch dependencies, not full repository build/CI); production SQL independently exercised on eight company scopes. The live database was only read.
- Full accounting certification remains open: reconcile each item/location opening + inward - outward + signed bridge with historical closing, inventory ledger and GL, using one consistent transaction and applicable accounting basis. Current saved costs are not a guarantee of historic accounting accuracy. Exact transfer destination carrying cost variance, pre-cutover evidence coverage, missing costs, historical edits and amendment visibility still require independent validation; factory and retail adapters are not implemented.
- No UI, no endpoint, no deployment. Phase 4 can consume raw negative movement/bridge events and separately calculate commercial sales/COGS. CI, release and final end-to-end checks deferred to Phase 14.
