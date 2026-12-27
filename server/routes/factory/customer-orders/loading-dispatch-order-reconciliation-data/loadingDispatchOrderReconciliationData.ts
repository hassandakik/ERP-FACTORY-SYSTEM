/**
 * Phase 7: company-scoped read of original Pending Loading, all CLOSED trucks,
 * posted vouchers, frozen bale evidence and generated ERP PO files.
 * This never reads another company's Normal ERP receipts (RLS isolation).
 */
import { sql } from "drizzle-orm";
import { MoneyDecimal } from "../../../../lib/money";
import type { DbTransaction } from "../../../../db";
import { resultRows } from "../../../../lib/queryResult";
import { loadFactoryLoadingDispatchComparisonSnapshot } from "../loadingDispatchComparisonRoutes";
import {
  calculateOrderDispatchReconciliation,
  OrderReconciliationError,
  type OrderFinancialTripEvidence,
} from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationModel";
import {
  attachFinancialBalesTx,
  id,
  loadOrderTripFinancialsTx,
  readOrderChargesTx,
  readOrderCustomerIdTx,
  readOrderDispatchApprovalTx,
  str,
  type OrderReconciliationScope,
  type RepoRead,
} from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationSources";

export { readOrderDispatchApprovalTx };
export type {
  ApprovedReconciliation,
  OrderReconciliationScope,
} from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationSources";

type FinancialSourceRow = Record<string, unknown>;
type SalesVoucherTotals = Record<string, unknown> | undefined;

async function query(tx: DbTransaction, template: ReturnType<typeof sql>) {
  return resultRows(await tx.execute(template));
}

function postingRecordMatches(source: FinancialSourceRow, financial: OrderFinancialTripEvidence, vouchers: number[]) {
  const countGoodIds = vouchers.length === new Set(vouchers).size;
  const sameSource = str(source.postedFingerprint) === financial.sourceFingerprint;
  const sameAmount =
    /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(str(source.postedAmount)) &&
    new MoneyDecimal(str(source.postedAmount)).eq(new MoneyDecimal(financial.customerTotal));
  if (!source.postingId || !countGoodIds || !sameSource || !sameAmount) return false;
  return !(Number(financial.customerTotal) > 0 && !vouchers.length);
}

/** Voucher ids of a signed POST record that matches its financial, or null when it cannot verify. */
function signedPostingVoucherIds(source: FinancialSourceRow, financial: OrderFinancialTripEvidence) {
  if (!["POSTED", "CONSOLIDATED"].includes(financial.status)) return null;
  const vouchers = Array.isArray(source.voucherIds) ? source.voucherIds.map(id) : [];
  return postingRecordMatches(source, financial, vouchers) ? vouchers : null;
}

async function liveVoucherCountTx(tx: DbTransaction, scope: OrderReconciliationScope, vouchers: number[]) {
  if (!vouchers.length) return 0;
  const [row] = await query(
    tx,
    sql`
        SELECT COUNT(*)::integer AS count FROM vouchers
         WHERE company_id=${scope.companyId}
           AND id IN (${sql.join(
             vouchers.map((v) => sql`${v}`),
             sql`,`
           )})
           AND deleted_at IS NULL AND COALESCE(optional,FALSE)=FALSE
      `
  );
  return Number(row?.count ?? 0);
}

// A zero-priced bale trip with no fees or expenses may correctly
// have a signed POST record but no debit/credit voucher.
function zeroPricedTripVerified(financial: OrderFinancialTripEvidence) {
  return (
    new MoneyDecimal(financial.customerTotal).isZero() &&
    new MoneyDecimal(financial.goodsSubtotal).isZero() &&
    new MoneyDecimal(financial.billableChargesTotal).isZero() &&
    new MoneyDecimal(financial.discountTotal).isZero()
  );
}

async function isPostingReversedTx(
  tx: DbTransaction,
  scope: OrderReconciliationScope,
  financial: OrderFinancialTripEvidence,
  postingId: unknown
) {
  const [reversed] = await query(
    tx,
    sql`
      SELECT id FROM factory_dispatch_trip_postings
       WHERE company_id=${scope.companyId} AND order_id=${scope.orderId}
         AND dispatch_id=${financial.dispatchId} AND kind='REVERSAL'
         AND reverses_posting_id=${id(postingId)}
       LIMIT 1
    `
  );
  return Boolean(reversed);
}

async function readSalesVoucherTotalsTx(
  tx: DbTransaction,
  scope: OrderReconciliationScope,
  customerId: number,
  financial: OrderFinancialTripEvidence,
  vouchers: number[]
): Promise<SalesVoucherTotals> {
  const salesNumber = `FDTR-${scope.companyId}-${financial.dispatchId}-${financial.revision}`;
  const [actual] = await query(
    tx,
    sql`
      SELECT v.id,
        COALESCE(SUM(CASE WHEN ve.customer_id=${customerId}
          THEN ve.debit_amount-ve.credit_amount ELSE 0 END),0)::text AS "customerDebit",
        COALESCE(SUM(CASE WHEN la.code='FACTORY_DISPATCH_CLEARING'
          AND ve.customer_id IS NULL
          THEN ve.credit_amount-ve.debit_amount ELSE 0 END),0)::text AS "goodsClearingCredit"
      FROM vouchers v
      JOIN voucher_entries ve ON ve.voucher_id=v.id
      LEFT JOIN ledger_accounts la ON la.id=ve.ledger_account_id
        AND la.company_id=v.company_id
      WHERE v.company_id=${scope.companyId} AND v.voucher_number=${salesNumber}
        AND v.id IN (${sql.join(
          vouchers.map((v) => sql`${v}`),
          sql`,`
        )})
        AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE
      GROUP BY v.id
    `
  );
  return actual;
}

function salesVoucherAgrees(financial: OrderFinancialTripEvidence, actual: SalesVoucherTotals) {
  const hasFinancialCustomer = Number(financial.customerTotal) > 0;
  const hasGoods = Number(financial.goodsSubtotal) > 0;
  if (hasGoods || hasFinancialCustomer) {
    return Boolean(
      actual &&
      new MoneyDecimal(str(actual.customerDebit)).eq(financial.customerTotal) &&
      new MoneyDecimal(str(actual.goodsClearingCredit)).eq(financial.goodsSubtotal)
    );
  }
  // When a POST with no customer and no goods legitimately has only
  // internal expenses (zero-price dispatch), there need not be an FDTR
  // voucher. Such cases are still audited by their exact expense vouchers.
  return (
    !actual ||
    (new MoneyDecimal(str(actual.customerDebit)).isZero() && new MoneyDecimal(str(actual.goodsClearingCredit)).isZero())
  );
}

// Verify every original POST record references live, non-optional
// vouchers in the same Factory company. Never count a reversed, deleted or
// unlinked voucher simply because the control row still says POSTED.
async function verifyTripPostingTx(
  tx: DbTransaction,
  scope: OrderReconciliationScope,
  customerId: number,
  source: FinancialSourceRow,
  financial: OrderFinancialTripEvidence
) {
  const vouchers = signedPostingVoucherIds(source, financial);
  if (!vouchers) return;
  const liveCount = await liveVoucherCountTx(tx, scope, vouchers);
  if (liveCount !== vouchers.length) return;
  if (vouchers.length === 0) {
    financial.postingVerified = zeroPricedTripVerified(financial);
    return;
  }
  // Original customer receivable MUST be tied to the exact FDTR voucher,
  // never merely an arbitrary voucher in the same company. Reversals or a
  // replaced sales voucher block the signed combined invoice.
  if (await isPostingReversedTx(tx, scope, financial, source.postingId)) return;
  const actual = await readSalesVoucherTotalsTx(tx, scope, customerId, financial, vouchers);
  if (!salesVoucherAgrees(financial, actual)) return;
  financial.postingVerified = true;
}

export async function loadOrderDispatchReconciliationTx(
  tx: DbTransaction,
  scope: OrderReconciliationScope
): Promise<RepoRead> {
  const physical = await loadFactoryLoadingDispatchComparisonSnapshot(tx, scope.companyId, scope.orderId);
  if (!physical)
    throw new OrderReconciliationError(
      "RECONCILIATION_ORDER_MISSING",
      "Pending Loading not found in the selected Factory company",
      404
    );
  if ("notFoundTrip" in physical)
    throw new OrderReconciliationError("RECONCILIATION_ORDER_MISSING", "Pending Loading not found", 404);
  const { financialRows, mapped } = await loadOrderTripFinancialsTx(tx, scope);
  const customerId = await readOrderCustomerIdTx(tx, scope);
  for (let index = 0; index < mapped.length; index++) {
    await verifyTripPostingTx(tx, scope, customerId, financialRows[index], mapped[index]);
  }
  if (mapped.length) await attachFinancialBalesTx(tx, scope, mapped);
  const chargeRows = await readOrderChargesTx(tx, scope);
  const stored = await readOrderDispatchApprovalTx(tx, scope);
  const result = calculateOrderDispatchReconciliation({
    companyId: scope.companyId,
    orderId: scope.orderId,
    status: str(physical.order.status),
    deleted: Boolean(physical.order.deletedAt),
    invoiceNumber: physical.order.invoiceNumber == null ? null : str(physical.order.invoiceNumber),
    loaded: physical.loaded,
    scans: physical.scans,
    trips: physical.trips,
    financials: mapped,
    orderCharges: chargeRows.map((c) => ({
      id: id(c.id),
      name: str(c.name),
      amount: str(c.amount),
    })),
  });
  return { result, stored, orderStatus: str(physical.order.status) };
}
