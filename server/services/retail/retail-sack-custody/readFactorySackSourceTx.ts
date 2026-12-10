/**
 * Read immutable Factory dispatch evidence for a retail sack. The caller must
 * authorize Factory company access and use a Factory-scoped transaction. This
 * is deliberately NOT a public route or an authorization decision. The
 * returned evidence establishes bale identity and price, not that a Retail
 * supplier payable exists. The receiving workflow still needs a verified
 * counterparty relationship and exact posting identity.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { readFactorySackAllocationsTx } from "./readFactorySackOrderChargesTx";
import { resultRows } from "../../../lib/queryResult";
import {
  loadPostedTripPoSourceTx,
  type TripPoScope,
} from "../../../routes/factory/customer-orders/loadingDispatchPoExportData";

type Dispatch = Awaited<ReturnType<typeof loadPostedTripPoSourceTx>>;
async function validateDispatchSource(tx: DbTransaction, scope: TripPoScope, source: Dispatch, baleId: number) {
  const [credited] = resultRows(
    await tx.execute(sql`SELECT id FROM retail_stock_operations
    WHERE company_id=${scope.companyId} AND operation_type='sack_combined_trip_credit' AND reference_id=${String(source.financialId)}
    AND idempotency_key=${`sack-final-credit:${source.financialId}:${source.revision}`} LIMIT 1`)
  );
  if (credited) throw Error("The combined invoice already has a commercial credit for this truck");
  if (source.currency !== "USD" || !/^[a-f0-9]{64}$/.test(source.sourceFingerprint)) {
    throw new Error("Unsupported or invalid Factory dispatch source");
  }
  const candidates = source.bales.filter((bale) => bale.baleId === baleId);
  if (candidates.length !== 1) throw new Error("Bale must occur exactly once in the financially posted dispatch");
  return candidates[0];
}

async function readCustomer(tx: DbTransaction, scope: TripPoScope) {
  const [order] = resultRows(
    await tx.execute(sql`
    SELECT customer_id AS "customerId" FROM customer_orders
     WHERE company_id=${scope.companyId} AND id=${scope.orderId} AND deleted_at IS NULL
  `)
  );
  const customerId = Number(order?.customerId);
  if (!Number.isSafeInteger(customerId) || customerId < 1) throw new Error("Factory customer identity is missing");
  return customerId;
}

async function readVoucherIds(tx: DbTransaction, scope: TripPoScope, source: Dispatch) {
  // The signed trip header is not sufficient: tie its total to the live
  // original receivable journal, not an arbitrary voucher or balance cache.
  const postings = resultRows(
    await tx.execute(sql`
    SELECT p.id,p.voucher_ids AS "voucherIds"
    FROM factory_dispatch_trip_postings p
    WHERE p.company_id=${scope.companyId} AND p.order_id=${scope.orderId}
      AND p.dispatch_id=${scope.dispatchId} AND p.financial_id=${source.financialId}
      AND p.posting_revision=${source.revision} AND p.kind='POST'
      AND p.source_fingerprint=${source.sourceFingerprint}
      AND NOT EXISTS (SELECT 1 FROM factory_dispatch_trip_postings r
        WHERE r.company_id=p.company_id AND r.financial_id=p.financial_id AND r.kind='REVERSAL'
          AND r.reverses_posting_id=p.id)
    LIMIT 2
  `)
  );
  if (postings.length !== 1 || !Array.isArray(postings[0].voucherIds))
    throw Error("Factory receivable posting identity is missing or reversed");
  const voucherIds = postings[0].voucherIds.map(Number);
  if (voucherIds.some((id) => !Number.isSafeInteger(id) || id < 1) || new Set(voucherIds).size !== voucherIds.length)
    throw Error("Invalid Factory posting voucher identities");
  return voucherIds;
}

async function readReceivable(
  tx: DbTransaction,
  scope: TripPoScope,
  source: Dispatch,
  customerId: number,
  voucherIds: number[]
) {
  const receivableRows = voucherIds.length
    ? resultRows(
        await tx.execute(sql`
    SELECT v.id,
      COALESCE(SUM(CASE WHEN ve.customer_id=${customerId} THEN ve.debit_amount-ve.credit_amount ELSE 0 END),0)::text AS "customerDebit",
      COALESCE(SUM(CASE WHEN ve.customer_id IS NOT NULL AND ve.customer_id<>${customerId}
        THEN ABS(ve.debit_amount)+ABS(ve.credit_amount) ELSE 0 END),0)::text AS "otherCustomer",
      COALESCE(SUM(CASE WHEN a.code='FACTORY_DISPATCH_CLEARING' AND ve.customer_id IS NULL
        THEN ve.credit_amount-ve.debit_amount ELSE 0 END),0)::text AS "goodsClearing",
      COALESCE(SUM(ve.debit_amount-ve.credit_amount),0)::text AS "net"
    FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id=v.id AND ve.company_id=v.company_id
    LEFT JOIN ledger_accounts a ON a.id=ve.ledger_account_id AND a.company_id=v.company_id
    WHERE v.company_id=${scope.companyId}
      AND v.id IN (${sql.join(
        voucherIds.map((id) => sql`${id}`),
        sql`,`
      )})
      AND v.voucher_number=${`FDTR-${scope.companyId}-${scope.dispatchId}-${source.revision}`}
      AND v.source_module='FACTORY' AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE
      AND v.reversal_of_voucher_id IS NULL
      AND NOT EXISTS(SELECT 1 FROM vouchers r WHERE r.company_id=v.company_id AND r.reversal_of_voucher_id=v.id
        AND r.deleted_at IS NULL AND COALESCE(r.optional,FALSE)=FALSE)
    GROUP BY v.id
  `)
      )
    : [];
  return receivableRows;
}

function verifyReceivable(source: Dispatch, receivableRows: Awaited<ReturnType<typeof readReceivable>>) {
  const expectedCustomer = new MoneyDecimal(source.customerTotal),
    expectedGoods = new MoneyDecimal(source.goodsSubtotal);
  const needsJournal =
    !expectedCustomer.isZero() ||
    !expectedGoods.isZero() ||
    !new MoneyDecimal(source.billableChargesTotal).isZero() ||
    !new MoneyDecimal(source.discountTotal).isZero();
  if (
    receivableRows.length > 1 ||
    (needsJournal && receivableRows.length !== 1) ||
    receivableRows.some(
      (r) =>
        !new MoneyDecimal(String(r.customerDebit)).eq(expectedCustomer) ||
        !new MoneyDecimal(String(r.goodsClearing)).eq(expectedGoods) ||
        !new MoneyDecimal(String(r.otherCustomer)).isZero() ||
        !new MoneyDecimal(String(r.net)).isZero()
    )
  )
    throw Error("Actual Factory customer receivable does not reconcile to the frozen trip");
}

async function readFrozenBale(tx: DbTransaction, scope: TripPoScope, source: Dispatch, baleId: number) {
  const frozen = resultRows(
    await tx.execute(sql`
    SELECT id, bale_reference AS "baleReference", source_scan_id::text AS "sourceScanId",
           line_total::text AS "lineTotal", article_code AS "articleCode",
           product_name AS "productName"
      FROM factory_dispatch_trip_financial_bales
     WHERE company_id=${scope.companyId} AND financial_id=${source.financialId}
       AND order_id=${scope.orderId} AND dispatch_id=${scope.dispatchId}
       AND snapshot_revision=${source.revision} AND bale_id=${baleId}
     LIMIT 2
  `)
  );
  const bale = frozen[0];
  if (
    frozen.length !== 1 ||
    !bale ||
    typeof bale.baleReference !== "string" ||
    !bale.baleReference.trim() ||
    typeof bale.sourceScanId !== "string" ||
    !/^\d+$/.test(bale.sourceScanId)
  ) {
    throw new Error("Frozen physical bale evidence is missing or ambiguous");
  }
  return {
    baleReference: bale.baleReference,
    sourceScanId: bale.sourceScanId,
    lineTotal: bale.lineTotal,
    articleCode: bale.articleCode,
    productName: bale.productName,
  };
}

export async function readFactorySackSourceTx(tx: DbTransaction, scope: TripPoScope, baleId: number, lock = true) {
  if (![scope.companyId, scope.orderId, scope.dispatchId, baleId].every((n) => Number.isSafeInteger(n) && n > 0)) {
    throw new Error("Invalid Factory sack source identity");
  }
  // Existing shared reader checks the physically closed trip, posted revision,
  // live vouchers, frozen charge evidence and duplicate trip membership.
  const source = await loadPostedTripPoSourceTx(tx, scope, lock);

  const candidate = await validateDispatchSource(tx, scope, source, baleId);
  const customerId = await readCustomer(tx, scope);
  const voucherIds = await readVoucherIds(tx, scope, source);
  const receivable = await readReceivable(tx, scope, source, customerId, voucherIds);
  verifyReceivable(source, receivable);
  const bale = await readFrozenBale(tx, scope, source, baleId);
  const price = new MoneyDecimal(String(bale.lineTotal));
  if (!price.isFinite() || price.lt(0) || !price.eq(candidate.lineTotal)) {
    throw new Error("Factory sack price does not reconcile to the posted source");
  }
  const allocationPlan = await readFactorySackAllocationsTx(tx, scope, source);
  const allocation = allocationPlan.lines.find((line) => line.baleId === baleId);
  if (!allocation || !price.eq(allocation.goodsCost)) throw Error("Factory sack allocation is missing");
  return {
    factoryCompanyId: scope.companyId,
    orderId: scope.orderId,
    dispatchId: scope.dispatchId,
    financialId: source.financialId,
    revision: source.revision,
    customerId,
    baleId,
    baleReference: bale.baleReference,
    sourceScanId: bale.sourceScanId,
    articleCode: String(bale.articleCode),
    productName: String(bale.productName),
    sourceFingerprint: source.sourceFingerprint,
    currency: "USD" as const,
    goodsCost: price.toFixed(2),
    billableChargeCost: allocation.billableChargeCost,
    discountCost: allocation.discountCost,
    orderChargeCost: allocation.orderChargeCost,
    orderChargeFingerprint: allocation.orderChargeFingerprint,
    payableCost: allocation.payableCost,
    allocationVersion: 1 as const,
    tripGoodsTotal: source.goodsSubtotal,
    tripCustomerTotal: allocationPlan.expectedReceivable,
    tripBillableCharges: source.billableChargesTotal,
    tripDiscountTotal: source.discountTotal,
  };
}
