import type { Request } from "express";
import { and, eq, ne, sql } from "drizzle-orm";
import {
  customerBalances,
  customerOrderBales,
  customerOrderLines,
  customerOrders,
  factoryBales,
  factoryBaleProducts,
  factoryInvoiceLoadingSessions,
} from "@shared/schema";
import { db } from "../../../../db";
import { sumMoney, toMoney } from "../../../../lib/money";
import {
  hasAnyPhysicalDispatchTx,
  hasLiveFinancialTripTx,
} from "../../../../services/factory/dispatchTripFinancialGuards";
import { freezeCanonicalInvoiceDocument } from "../../../../services/factoryInvoiceDocumentService";
import { acquireProformaCapacityTransactionLock } from "../proformaCapacityConcurrency";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../priorityScanQueue";
import { lockCustomerOrderTx, syncOrderTotalsTx, recalculateFinalizedOrderChargesTx } from "../orderChargeLedger";
import { syncLoadingStartedDaybookTotal } from "../loadingDaybookAmount";
import { company, id } from "./registerFinalizedReturnReadRoutes";
import {
  auditReferenceCorrectionTx,
  moveReferenceTx,
  normalized,
  priceAddedReferenceTx,
  refuse,
  writeArticleLineTx,
  type Correction,
} from "./finalized-reference-correction-steps";

/** Amend an ordinary finalized container, never a financially posted dispatch trip.
 * All stock, historical pricing, receivable, daybook, GL and export writes commit together.
 */
export async function applyFinalizedReferenceCorrection(req: Request) {
  const cid = company(req);
  const oid = id(req.body.orderId);
  const correction: Correction = req.body.referenceCorrection;
  const reason = String(req.body.reason ?? "").trim();
  const expected = String(req.body.expectedTotal ?? "").trim();
  if (
    !cid ||
    !oid ||
    !correction.reference.trim() ||
    reason.length < 5 ||
    reason.length > 500 ||
    req.body.confirmReturn !== true ||
    !/^[0-9]+(?:\.[0-9]{1,2})?$/.test(expected)
  ) {
    refuse("Select the invoice, enter a REF and reason, and confirm the physical correction.");
  }
  const actor = String(req.session.username || req.session.userId || "admin");
  return db.transaction(async (tx) => {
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
    const order = await lockCustomerOrderTx(tx, cid, oid);
    if (
      !order ||
      order.deletedAt ||
      order.status !== "FINALIZED" ||
      !order.invoiceNumber ||
      !(
        order.containerNumber ||
        order.loadingStartedAt ||
        order.loadingFinalizedAt ||
        order.previousStatus === "LOADING"
      )
    ) {
      refuse("Only finalized container invoices can be corrected here.");
    }
    if (order.proformaIdUsed !== initial.proformaIdUsed) refuse("Invoice changed; refresh.");
    if (
      order.dispatchBatchId ||
      (await hasAnyPhysicalDispatchTx(tx, cid, oid)) ||
      (await hasLiveFinancialTripTx(tx, cid, oid))
    ) {
      refuse("This invoice has dispatch trips. Use the dispatch correction workflow.");
    }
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
    const assignments = await tx
      .select()
      .from(customerOrderBales)
      .where(eq(customerOrderBales.orderId, oid))
      .for("update");
    const lines = await tx.select().from(customerOrderLines).where(eq(customerOrderLines.orderId, oid)).for("update");
    if (
      assignments.length !== order.totalQtyBales ||
      lines.reduce((n, l) => n + l.qty, 0) !== assignments.length ||
      !sumMoney(lines.map((l) => l.totalPrice)).eq(toMoney(order.subtotalBales))
    ) {
      refuse("Existing invoice lines and physical REFs do not reconcile. Repair them first.");
    }
    const existing = assignments.find((a) => a.baleId === bale.id);
    const other = await tx.execute(sql`
      SELECT 1 FROM customer_order_bales a JOIN customer_orders o ON o.id = a.order_id
      WHERE a.bale_id = ${bale.id} AND o.id <> ${oid} AND o.company_id = ${cid}
        AND o.deleted_at IS NULL AND o.status <> 'CANCELLED' LIMIT 1
    `);
    if (other.rows.length) refuse("REF is assigned to another active order.");
    if (correction.action === "add" && (existing || bale.status !== "IN_STOCK"))
      refuse("REF is already loaded or is not available in stock.");
    if (correction.action === "remove" && (!existing || !["SOLD", "IN_STOCK"].includes(bale.status)))
      refuse("REF is not on this invoice or cannot be returned to stock.");
    if (correction.action === "remove" && assignments.length <= 1)
      refuse("Cannot remove the last REF. Use the invoice cancellation workflow.");
    if (!bale.erpLocationId || (existing && existing.locationId !== bale.erpLocationId))
      refuse("REF stock location is missing or changed. Reconcile stock first.");
    if (
      correction.action === "add" &&
      order.locationId &&
      order.locationId !== bale.erpLocationId &&
      !assignments.some((a) => a.locationId === bale.erpLocationId)
    )
      refuse("REF is not at a location associated with this container.");

    const [product] = bale.productId
      ? await tx
          .select()
          .from(factoryBaleProducts)
          .where(and(eq(factoryBaleProducts.companyId, cid), eq(factoryBaleProducts.id, bale.productId)))
      : [];
    const code = existing?.articleCode || bale.articleCode || product?.articleCode;
    if (!code?.trim()) refuse("REF is missing an article code.");
    const matches = lines.filter((l) => normalized(l.articleCode) === normalized(code));
    if (matches.length > 1) refuse("Duplicate invoice article lines must be reconciled first.");
    const line = matches[0];
    const article = line?.articleCode || code.trim();
    const oldGroup = assignments.filter((a) => normalized(a.articleCode) === normalized(article));
    const oldWeight = sumMoney(oldGroup.map((a) => a.weight));
    let mode = line?.pricingMode ?? "per_bale";
    let rate = toMoney(line?.pricePerKg);
    if (line) {
      if (mode !== "per_bale" && mode !== "per_kg") refuse("Unknown historical pricing mode.");
      const oldTotal =
        mode === "per_kg" ? oldWeight.times(rate).toDecimalPlaces(2) : sumMoney(oldGroup.map((a) => a.priceUsed));
      if (
        oldGroup.length !== line.qty ||
        !oldWeight.eq(toMoney(line.totalWeight)) ||
        !oldTotal.eq(toMoney(line.totalPrice)) ||
        (mode === "per_kg" && !rate.gt(0))
      ) {
        refuse("Historical article pricing or weight does not reconcile. Review before changing.");
      }
    } else if (oldGroup.length || correction.action === "remove") {
      refuse("Existing REF has no matching invoice line.");
    }
    let used = toMoney(existing?.priceUsed);
    if (correction.action === "add") {
      ({ used, mode, rate } = await priceAddedReferenceTx(tx, {
        cid,
        oid,
        order,
        bale,
        line,
        article,
        correction,
        mode,
        rate,
      }));
    }

    const name = line?.baleName || bale.productName || product?.name || article;
    const nameAr = line?.baleNameAr || bale.productNameAr || product?.nameAr || null;
    const qty = oldGroup.length + (correction.action === "add" ? 1 : -1);
    const weight =
      correction.action === "add" ? oldWeight.plus(toMoney(bale.weightKg)) : oldWeight.minus(toMoney(existing?.weight));
    const value =
      mode === "per_kg"
        ? weight.times(rate).toDecimalPlaces(2)
        : sumMoney(oldGroup.map((a) => a.priceUsed)).plus(correction.action === "add" ? used : used.negated());
    if (weight.lt(0) || value.lt(0)) refuse("Correction would produce invalid invoice totals.");

    await moveReferenceTx(tx, {
      req,
      cid,
      oid,
      correction,
      bale,
      locationId: bale.erpLocationId,
      existing,
      article,
      name,
      nameAr,
      used,
      actor,
      reason,
    });
    await writeArticleLineTx(tx, { oid, line, article, name, nameAr, qty, weight, value, mode, rate });
    const subtotal = toMoney(order.subtotalBales).minus(toMoney(line?.totalPrice)).plus(value);
    const newQty = assignments.length + (correction.action === "add" ? 1 : -1);
    await tx
      .update(customerOrders)
      .set({
        subtotalBales: subtotal.toFixed(2),
        totalQtyBales: newQty,
        updatedAt: new Date(),
      })
      .where(and(eq(customerOrders.id, oid), eq(customerOrders.companyId, cid)));
    await recalculateFinalizedOrderChargesTx(tx, { ...order, subtotalBales: subtotal.toFixed(2) });
    await syncLoadingStartedDaybookTotal(tx, oid);
    await syncOrderTotalsTx(tx, cid, oid);
    const document = await freezeCanonicalInvoiceDocument(oid, cid, true, tx);
    if (
      !document ||
      document.dispatchTrips ||
      document.totalQtyBales !== newQty ||
      !toMoney(document.subtotalBales).eq(subtotal) ||
      !toMoney(document.grandTotal).eq(original.minus(toMoney(line?.totalPrice)).plus(value))
    ) {
      refuse("Invoice export could not be reconciled; no changes were saved.");
    }
    await auditReferenceCorrectionTx(tx, {
      req,
      cid,
      oid,
      invoiceNumber: order.invoiceNumber,
      correction,
      reference: bale.referenceNumber,
      reason,
      originalTotal: original,
      revisedTotal: toMoney(document.grandTotal),
    });
    return {
      invoiceNumber: order.invoiceNumber,
      reference: bale.referenceNumber,
      quantity: newQty,
      originalTotal: original.toFixed(2),
      revisedTotal: toMoney(document.grandTotal).toFixed(2),
      snapshotUpdated: true,
    };
  });
}
