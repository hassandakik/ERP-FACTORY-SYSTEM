# Kolwezi sales transfer | Phase 1 audit

Reviewed main at `e82a2aa88b69db311f8878f76053e9295c320be7`. This is a design and executable characterization of the current code. No route, migration, account creation, stock write or deployment is included. The periodic source entry reconciles under the conditions below. Production posting remains disabled.

Run from a dependency-installed checkout with `node --import tsx --test scripts/audits/kolwezi-sales-transfer.node.test.mjs`. Eleven checks use the existing report, account classifier, money, trade allocation, PO preview and destination voucher functions. The supplier and stock inputs are synthetic. Tests describing gaps pass when the gap is reproduced. Change those expectations in the corresponding implementation phase.

## Agreed workflow

1. A regular user can prepare multiple drafts. Only an owner or admin with the relevant company access may confirm, revise or reverse. Enforce on the server, including import, direct URLs and retries. Manual resale requires authority in Hassan Trading. Preserve existing destination receipt permissions.
2. The initial order selects every positive stock row at the Kolwezi location in Lubumbashi, one supplier selected by the operator, one logical order. Omit zeros. Export negatives separately with source, item, quantity and value. Leave them untouched. Flag zero-quantity residual value, missing costs and conflicting identities in the preview. Future orders may mix authorized locations in one ERP company. Keep normal transfers unchanged.
3. Confirm at current source average cost. Issue stock once and create one linked Hassan Trading Properties OTW PO. No Hassan warehouse receipt. The operator chooses when to resell directly at cost. Only then create one linked Kolwezi OTW PO, for automatic delivery or Excel import. Offload into an active location owned by Kolwezi. Support other ERP companies through scoped relationships. Account and cash migration are excluded.
4. Preserve group, code, name, units, aliases and barcodes with explicit company-local mappings. Report collisions before confirmation. Do not infer common ownership by a matching name. No automatic payment, settlement or markup.

## Accounting proof and boundaries

For a periodic source company, let V equal the exact inventory value relieved. In the agreed example V is $100,000. Post one voucher through `server/services/accounting/erp-voucher-posting/erpVoucherPosting.ts` using a stable source identity.

| Source line | Debit | Credit |
| --- | ---: | ---: |
| Selected supplier, e.g. Lubumbashi Goods Credit, using supplierId | 100,000 | 0 |
| Sold Stock, a postable Direct Expense leaf, using ledgerAccountId | 0 | 100,000 |

No extra sale, revenue, COGS, Hassan Trading counter-entry or payment in Lubumbashi. Proposed code `SOLD_STOCK` avoids the reserved PURCHASES prefix and inventory exclusions. Verify the company's actual supplier and account IDs and posting eligibility. A supplier debit can cross into an advance. Show the resulting signed balance before posting.

| Calculation in isolation | Before | After | Change |
| --- | ---: | ---: | ---: |
| Stock on floor | 125,000 | 25,000 | −100,000 |
| Selected supplier payable | 150,000 | 50,000 | −100,000 |
| Stock less payable | −25,000 | −25,000 | 0 |
| Direct expenses | 0 | −100,000 | −100,000 |
| Opening stock less closing stock | 0 | 100,000 | 100,000 |
| Periodic profit | 0 | 0 | 0 |

The Net Position calculation models the signed supplier balance separately. The real classifier excludes Sold Stock from balance sheet accounts. See `server/netPositionHelper.ts`, `server/services/accounting/balances/netPositionPartiesHelpers.ts` and `server/helpers/calculateNetPositionAsOf.ts`. Confirm the full supplier reader, aging and dashboard against PostgreSQL before enabling writes. The test does not read production balances.

### Two cases that fail the zero-profit requirement

- Multi-month Excel. `server/routes/net-profit-excel/netProfitExcelRoute.ts` passes zero stock terms and monthly mode for each month. `server/services/reports/netProfitExcelSheetsComputeStats.ts` includes the direct expense credit. The example displays +$100,000 in the affected month and $0 overall. Before release, include the corresponding stock relief exactly once in the affected monthly computation, including reversal dates. Verify the summary and detail columns against the period statement without changing unrelated sales.
- Perpetual inventory. `server/services/accounting/perpetualInventory/reportBasis.ts` and `server/services/inventory/stock-valuation/readNetProfitStockValues.ts` suppress computed stock when the ledger carries it. The isolated voucher then shows +$100,000 without a matching ledger cost release. Determine basis at the effective date, including revisions. Verify any existing automatic inventory journals. Block unsupported combinations until a balanced, nonduplicating release is proven. Do not silently add a second source voucher.

### Properties and destination

Resolve the original creditor and intercompany relationship from verified IDs. `shared/schema/intercompanyRelationshipPoliciesHelpers.ts` separates destination supplier and source receivable. A renamed supplier can already be the Properties control account, as illustrated in `tests/intercompany-trading-setup-import-coverage.test.ts`. A label alone cannot identify the external creditor.

- If the debit reduces a mapped Properties payable, the mirror to validate is Dr Hassan OTW / Cr existing Lubumbashi receivable in Hassan. If the debt was already centralized, do not credit the external supplier again.
- If the debit removes a genuine external obligation, validate Dr Hassan OTW / Cr the mapped assumed external supplier in Hassan. Require evidence of the mapping and one debt owner. Never post both scenarios. These are conditional design cases, not verified production mappings. Do not apply payments automatically.
- At manual resale, replace Hassan OTW with its Kolwezi receivable at the same carried value. Kolwezi records Dr goods in transit / Cr Hassan supplier once via `container-trading-import/containerDestinationPosting.ts` under `server/services/intercompany`. Receipt replaces transit with inventory on the applicable basis. Reconcile both sides, open amounts and physical quantities after each transition.
- Existing `server/services/intercompany/postIntercompanyImportDocuments.ts` combines purchase and resale through `sourceCombinedPurchaseVoucherLines` and calls `autoAllocateNewTradeCreditTx`. Calling it unchanged would skip the manual hold and could consume previous credit. Separate the two events and keep existing unrelated imports unchanged.

### Charges

Track each charge by order, originating stage, unique line, amount, currency, account and revision. Capitalize a charge once and carry it forward. $100,000 goods + $1,500 source + $750 Hassan + $250 receiving gives $101,500 first PO, $102,250 second PO and $102,500 received. With 1,000 bales this adds $2.50 each. Allocate by quantity with deterministic residual cents using `payment-core/tradeRevisionMath.ts` and preserve the local component from `receipt/linkedReceiptLocalCharges.ts`.

Keep the source Sold Stock credit equal to relieved merchandise. Crediting $101,500 against only $100,000 of stock would overstate profit by $1,500 absent an offset. Resolve who incurred each charge and its existing payable or expense before passing it on. Reconcile charge funding and recovery in preview. Do not assume an expense account or duplicate an existing freight bill. Charge posting requires a separate fixture for each payer.

## Engineering findings and next-phase constraints

| Existing code under server/ | Consequence for the implementation |
| --- | --- |
| services/stock-transfer-lifecycle/aggregateSourceStockRequirements.ts and saveStockTransferLifecycleTx.ts | Reuse grouped item/location demand and lock ordering. The normal path requires a destination and moves both legs locally. Build an outbound issue path with no artificial local receipt. Re-read stock under lock and invalidate stale approvals. |
| inventoryHelperCreateNegativeLayer.ts and services/inventory/stock-valuation/stockValuation.ts | Stored total_value controls. Use exact pro-rata relief, taking remaining cents on depletion. Preserve relief per source row. Never reconstruct from displayed average. |
| services/intercompany/payment-core/tradeRevisionMath.ts | Rates above two decimals fail lineTotal. Three bales worth $10 become $9.99 at $3.33. Preserve exact line totals or use linked cent-balanced splits for whole units within the same PO. Reject any export that cannot round-trip. |
| routes/import/poImportExcelParser.ts | Preview groups by container then PO, accepts negative quantities and overwrites duplicate charge types. Use a unique shipment reference per order, positive lines, explicit barcode and currency, and one aggregated row per supported charge type. Retain detailed charges separately. Reject unknown or mismatched totals and stale spreadsheets before posting. |
| services/intercompany/planLinkedTradeReceipt.ts | Receipt groups by item and allocates charges by quantity. The 3,000-line limit applies before grouping. Count expanded rows in preflight. For larger orders implement bounded processing with global allocation and one atomic PO. Never truncate or split into multiple orders. |
| services/immutable-stock-transfer-revision-lifecycle/prepareStockTransferRevisionApproval.ts | Preserve item and source identity. Extend approval with order version, supplier, exact values, charge changes and affected company records. Prevent bypass via generic edit or delete routes. |
| services/intercompany/tradeSync.ts and tradeSyncHelpers.ts | Current line edits require unreceived stock. Retain this guard. After receipt, plan a dedicated correction using original relief and downstream movements. Include sold cost, returns, mixed stock, subsequent transfers, adjustments and on-hand value. Check the downstream guard in services/containers/offload-lifecycle/executeContainerOffloadLifecycleTxDownstreamGuard.ts. No blind delete and re-receive. |

## Phase 2 handoff and acceptance gates

Use an order header, immutable revisions, source rows, identity mappings, stage charges, document links and audit events. Persist source company, Properties company, destination, selected supplier, effective date and basis, actor and expected version. Separate order identity from display numbers. Uniqueness by order and stage prevents duplicate receiving POs. Delivery attempts use the same logical reference across Excel and automatic paths. Match version and payload digest before returning the existing result. Reject divergent replays.

Transitions are draft → confirmed with Hassan OTW → manually resold with Kolwezi OTW → received. Revisions keep prior evidence. Reverse in dependency order. Lock and commit all affected records within each transition together, including audit and idempotency records. Never hold a transaction across the manual wait. Verify company isolation and transaction scope before any cross-company writes.

Before production use, exercise the following against disposable PostgreSQL with actual posting and report readers.

- Confirm as owner/admin, reject regular-user confirmation, wrong-company access, stale versions and concurrent overdraw. Force failure after each write and prove complete rollback.
- Test one full location, negative exceptions, repeated items at different costs, residual cents, an order over 3,000 lines and a changed stock snapshot. Match total issued to both POs before stage charges.
- Verify both creditor cases with existing open credits. Confirm no automatic application, no duplicated debt, no premature resale and no double-counted transit. Reimport Excel after automatic delivery and repeat in reverse order.
- Compare periodic, monthly, dashboard, dated Net Position and profit reports. Exercise perpetual eligibility separately. Test all charge stages and cross-period revisions.
- Revise and reverse before resale, after resale, after receipt and after partial sales. Require change in received value to reconcile to remaining inventory, downstream cost and documented adjustments. Re-run retries and failed corrections.

Phase 1 concludes with conditional accounting validation and these identified gaps. Live mappings, balances, inventory counts, database effects and end-to-end operations remain unverified. No cash migration, cutover, release or merge is authorized by this audit.
