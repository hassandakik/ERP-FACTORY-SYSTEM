/**
 * Read immutable Factory dispatch evidence for a retail sack. The caller must
 * authorize Factory company access and use a Factory-scoped transaction. This
 * is deliberately NOT a public route or an authorization decision. The
 * returned evidence establishes bale identity and price, not that a Retail
 * supplier payable exists. The receiving workflow still needs a verified
 * counterparty relationship and exact posting identity.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { allocateFactorySackTrip } from "./allocateFactorySackTrip.mjs";
import { resultRows } from "../../lib/queryResult";
import { loadPostedTripPoSourceTx, type TripPoScope } from "../../routes/factory/customer-orders/loadingDispatchPoExportData";

export async function readFactorySackSourceTx(tx: DbTransaction, scope: TripPoScope, baleId: number, lock = true) {
  if (![scope.companyId, scope.orderId, scope.dispatchId, baleId].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error("Invalid Factory sack source identity");
  }
  // Existing shared reader checks the physically closed trip, posted revision,
  // live vouchers, frozen charge evidence and duplicate trip membership.
  const source = await loadPostedTripPoSourceTx(tx, scope, lock);
  if (source.currency !== "USD" || !/^[a-f0-9]{64}$/.test(source.sourceFingerprint)) {
    throw new Error("Unsupported or invalid Factory dispatch source");
  }
  const candidates = source.bales.filter(bale => bale.baleId === baleId);
  if (candidates.length !== 1) throw new Error("Bale must occur exactly once in the financially posted dispatch");
  const [order] = resultRows(await tx.execute(sql`
    SELECT customer_id AS "customerId" FROM customer_orders
     WHERE company_id=${scope.companyId} AND id=${scope.orderId} AND deleted_at IS NULL
  `));
  const customerId = Number(order?.customerId);
  if (!Number.isSafeInteger(customerId) || customerId < 1) throw new Error("Factory customer identity is missing");
  const frozen = resultRows(await tx.execute(sql`
    SELECT id, bale_reference AS "baleReference", source_scan_id::text AS "sourceScanId",
           line_total::text AS "lineTotal", article_code AS "articleCode",
           product_name AS "productName"
      FROM factory_dispatch_trip_financial_bales
     WHERE company_id=${scope.companyId} AND financial_id=${source.financialId}
       AND order_id=${scope.orderId} AND dispatch_id=${scope.dispatchId}
       AND snapshot_revision=${source.revision} AND bale_id=${baleId}
     LIMIT 2
  `));
  const bale = frozen[0];
  if (frozen.length !== 1 || !bale || typeof bale.baleReference !== "string" || !bale.baleReference.trim() ||
      typeof bale.sourceScanId !== "string" || !/^\d+$/.test(bale.sourceScanId)) {
    throw new Error("Frozen physical bale evidence is missing or ambiguous");
  }
  const price = new MoneyDecimal(String(bale.lineTotal));
  if (!price.isFinite() || price.lt(0) || !price.eq(candidates[0].lineTotal)) {
    throw new Error("Factory sack price does not reconcile to the posted source");
  }
  const allocation=allocateFactorySackTrip(source).find(line=>line.baleId===baleId);
  if(!allocation||!price.eq(allocation.goodsCost))throw Error("Factory sack allocation is missing");
  return {
    factoryCompanyId: scope.companyId, orderId: scope.orderId, dispatchId: scope.dispatchId,
    financialId: source.financialId, revision: source.revision, customerId, baleId,
    baleReference: bale.baleReference, sourceScanId: bale.sourceScanId,
    articleCode: String(bale.articleCode), productName: String(bale.productName),
    sourceFingerprint: source.sourceFingerprint, currency: "USD" as const,
    goodsCost: price.toFixed(2),
    billableChargeCost:allocation.billableChargeCost,
    discountCost:allocation.discountCost,
    payableCost:allocation.payableCost,
    allocationVersion:1 as const,
    tripGoodsTotal: source.goodsSubtotal, tripCustomerTotal: source.customerTotal,
    tripBillableCharges: source.billableChargesTotal, tripDiscountTotal: source.discountTotal,
  };
}
