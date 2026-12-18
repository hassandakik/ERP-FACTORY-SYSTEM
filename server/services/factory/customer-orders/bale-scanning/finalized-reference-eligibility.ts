import { and, eq, ne, sql } from "drizzle-orm";
import {
  customerBalances,
  customerOrderBales,
  customerOrderLines,
  customerOrders,
  factoryBales,
  factoryInvoiceLoadingSessions,
} from "@shared/schema";
import { sumMoney, toMoney } from "../../../../lib/money";
import { hasAnyPhysicalDispatchTx, hasLiveFinancialTripTx } from "../../dispatchTripFinancialGuards";
import { acquireProformaCapacityTransactionLock } from "../../../../routes/factory/customer-orders/proformaCapacityConcurrency";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../../../../routes/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { lockCustomerOrderTx } from "../../../../routes/factory/customer-orders/shared/orderChargeLedger";
import { ReturnBlocked } from "../../../../routes/factory/customer-orders/bale-scanning/finalized-returns-helpers";

export function refuse(reason: string): never {
  throw new ReturnBlocked(reason);
}

export type Correction = { action: "add" | "remove"; reference: string; unitPrice?: string; expectedQty: number };

import type { DbTransaction } from "../../../../db";
async function lockFinalizedInvoiceTx(tx: DbTransaction, cid: number, oid: number) {
  const initial = await lockInitialInvoiceTx(tx, cid, oid);
  const order = await lockCustomerOrderTx(tx, cid, oid);
  if (!order || order.deletedAt || order.status !== "FINALIZED" || !order.invoiceNumber || !hasLoadingHistory(order)) {
    refuse("Only finalized container invoices can be corrected here.");
  }
  if (order.proformaIdUsed !== initial.proformaIdUsed) refuse("Invoice changed; refresh.");
  await verifyDispatchTx(tx, cid, oid, order);
  const sessions = await tx
    .select({ id: factoryInvoiceLoadingSessions.id })
    .from(factoryInvoiceLoadingSessions)
    .where(
      and(
        eq(factoryInvoiceLoadingSessions.companyId, cid),
        eq(factoryInvoiceLoadingSessions.invoiceId, oid),
        ne(factoryInvoiceLoadingSessions.status, "CANCELLED")
      )
    )
    .limit(1);
  if (sessions.length) refuse("This invoice has a loading-scan session. Reconcile or cancel it before editing REFs.");
  return order;
}
async function verifyOpenBalanceTx({
  tx,
  cid,
  oid,
  order,
  expected,
  correction,
}: {
  tx: DbTransaction;
  cid: number;
  oid: number;
  order: Awaited<ReturnType<typeof lockFinalizedInvoiceTx>>;
  expected: string;
  correction: Correction;
}) {
  const original = toMoney(order.grandTotal);
  if (!original.eq(toMoney(expected)) || correction.expectedQty !== order.totalQtyBales)
    refuse("Invoice changed; refresh before correcting.");
  const balances = await tx
    .select()
    .from(customerBalances)
    .where(
      and(
        eq(customerBalances.companyId, cid),
        eq(customerBalances.referenceType, "INVOICE"),
        eq(customerBalances.referenceId, oid)
      )
    )
    .for("update");
  if (
    balances.length !== 1 ||
    balances[0].transactionType !== "SALE" ||
    !toMoney(balances[0].debitAmount).eq(original) ||
    !toMoney(balances[0].balance).eq(original) ||
    !toMoney(balances[0].creditAmount).isZero()
  ) {
    refuse("Invoice has allocated or adjusted payments. Reconcile them before changing its contents.");
  }

  return original;
}
async function lockPhysicalReferenceTx(tx: DbTransaction, cid: number, correction: Correction) {
  const reference = correction.reference.trim().toLowerCase();
  const physical = await tx
    .select()
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, cid),
        sql`(LOWER(${factoryBales.referenceNumber}) = ${reference} OR LOWER(${factoryBales.baleCode}) = ${reference})`
      )
    )
    .for("update");
  if (physical.length !== 1 || physical[0].deletedAt) refuse("REF not found or ambiguous in this company.");
  const bale = physical[0];
  return bale;
}
export async function lockCorrectionInputsTx(
  tx: DbTransaction,
  cid: number,
  oid: number,
  expected: string,
  correction: Correction
) {
  const order = await lockFinalizedInvoiceTx(tx, cid, oid);
  const original = await verifyOpenBalanceTx({ tx, cid, oid, order, expected, correction });
  const bale = await lockPhysicalReferenceTx(tx, cid, correction);
  const assignments = await tx
    .select()
    .from(customerOrderBales)
    .where(eq(customerOrderBales.orderId, oid))
    .for("update");
  const lines = await tx.select().from(customerOrderLines).where(eq(customerOrderLines.orderId, oid)).for("update");
  verifyTotals();
  function verifyTotals() {
    if (
      assignments.length !== order.totalQtyBales ||
      lines.reduce((n, l) => n + l.qty, 0) !== assignments.length ||
      !sumMoney(lines.map((l) => l.totalPrice)).eq(toMoney(order.subtotalBales))
    ) {
      refuse("Existing invoice lines and physical REFs do not reconcile. Repair them first.");
    }
  }
  const existing = assignments.find((a) => a.baleId === bale.id);
  const other = await tx.execute(sql`
      SELECT 1 FROM customer_order_bales a JOIN customer_orders o ON o.id = a.order_id
      WHERE a.bale_id = ${bale.id} AND o.id <> ${oid} AND o.company_id = ${cid}
        AND o.deleted_at IS NULL AND o.status <> 'CANCELLED' LIMIT 1
    `);
  if (other.rows.length) refuse("REF is assigned to another active order.");
  verifyAssignment();
  function verifyAssignment() {
    if (correction.action === "add" && (existing || bale.status !== "IN_STOCK"))
      refuse("REF is already loaded or is not available in stock.");
    if (correction.action === "remove" && (!existing || !["SOLD", "IN_STOCK"].includes(bale.status)))
      refuse("REF is not on this invoice or cannot be returned to stock.");
    if (correction.action === "remove" && assignments.length <= 1)
      refuse("Cannot remove the last REF. Use the invoice cancellation workflow.");
  }
  if (!bale.erpLocationId || (existing && existing.locationId !== bale.erpLocationId))
    refuse("REF stock location is missing or changed. Reconcile stock first.");
  verifyLocation();
  function verifyLocation() {
    if (
      correction.action === "add" &&
      order.locationId &&
      order.locationId !== bale.erpLocationId &&
      !assignments.some((a) => a.locationId === bale.erpLocationId)
    )
      refuse("REF is not at a location associated with this container.");
  }
  return { cid, oid, correction, order, original, bale, locationId: bale.erpLocationId, assignments, lines, existing };
}
async function lockInitialInvoiceTx(tx: DbTransaction, cid: number, oid: number) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${cid})`);
  const [initial] = await tx
    .select()
    .from(customerOrders)
    .where(and(eq(customerOrders.id, oid), eq(customerOrders.companyId, cid)));
  if (!initial) refuse("Invoice not found");
  if (initial.proformaIdUsed)
    await acquireProformaCapacityTransactionLock(tx, {
      companyId: cid,
      proformaId: initial.proformaIdUsed,
    });
  return initial;
}
async function verifyDispatchTx(
  tx: DbTransaction,
  cid: number,
  oid: number,
  order: NonNullable<Awaited<ReturnType<typeof lockCustomerOrderTx>>>
) {
  if (
    order.dispatchBatchId ||
    (await hasAnyPhysicalDispatchTx(tx, cid, oid)) ||
    (await hasLiveFinancialTripTx(tx, cid, oid))
  ) {
    refuse("This invoice has dispatch trips. Use the dispatch correction workflow.");
  }
}
function hasLoadingHistory(order: NonNullable<Awaited<ReturnType<typeof lockCustomerOrderTx>>>) {
  return (
    order.containerNumber || order.loadingStartedAt || order.loadingFinalizedAt || order.previousStatus === "LOADING"
  );
}
