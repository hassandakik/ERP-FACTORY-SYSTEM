import type { Request } from "express";
import { and, eq, ne, sql } from "drizzle-orm";
import {
  customerBalances,
  customerOrderBales,
  customerOrderBalesHistory,
  customerOrderBaleRemovals,
  customerOrderLines,
  customerOrders,
  factoryBales,
  factoryBaleProducts,
  customerProformaLines,
  factoryInvoiceLoadingSessions,
} from "@shared/schema";
import { db } from "../../../../db";
import { sumMoney, toMoney } from "../../../../lib/money";
import {
  hasAnyPhysicalDispatchTx,
  hasLiveFinancialTripTx,
} from "../../../../services/factory/dispatchTripFinancialGuards";
import { freezeCanonicalInvoiceDocument } from "../../../../services/factoryInvoiceDocumentService";
import { writeAuditEvent } from "../../../../services/audit/auditService";
import { acquireProformaCapacityTransactionLock } from "../proformaCapacityConcurrency";
import { reversePriorityAllocationForDeletedBaleTx } from "../priorityAutoAllocation";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../priorityScanQueue";
import { lockCustomerOrderTx, syncOrderTotalsTx, recalculateFinalizedOrderChargesTx } from "../orderChargeLedger";
import { syncLoadingStartedDaybookTotal } from "../loadingDaybookAmount";
import { company, id } from "./registerFinalizedReturnReadRoutes";
import { ReturnBlocked } from "./finalized-returns-helpers";

function refuse(reason: string): never {
  throw new ReturnBlocked(reason);
}

type Correction = { action: "add" | "remove"; reference: string; unitPrice?: string; expectedQty: number };

const normalized = (code: string | null | undefined) =>
  String(code ?? "")
    .trim()
    .toUpperCase();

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
      let defaultPrice = line?.pricePerBale;
      if (!line && order.proformaIdUsed) {
        const proforma = await tx
          .select()
          .from(customerProformaLines)
          .where(
            and(
              eq(customerProformaLines.proformaId, order.proformaIdUsed),
              sql`UPPER(TRIM(${customerProformaLines.articleCode})) = ${normalized(article)}`
            )
          );
        if (proforma.length > 1) refuse("Multiple proforma prices exist for this article. Review first.");
        const extra = await tx.execute(sql`
          SELECT price_per_bale::text AS price FROM customer_order_extra_expected_lines
           WHERE company_id = ${cid} AND order_id = ${oid}
             AND UPPER(TRIM(article_code)) = ${normalized(article)}
        `);
        if (extra.rows.length > 1) refuse("Multiple loading-specific prices exist for this article.");
        if (extra.rows.length) defaultPrice = String(extra.rows[0].price);
        else if (proforma[0]) {
          mode = proforma[0].pricingMode;
          rate = toMoney(proforma[0].pricePerKg);
          defaultPrice = proforma[0].pricePerBale;
        }
      }
      if (mode === "per_kg") {
        if (correction.unitPrice != null) {
          const supplied = toMoney(correction.unitPrice);
          if (line && !supplied.eq(rate))
            refuse("Existing per-kg invoice rates cannot be changed through a REF correction.");
          rate = supplied;
        }
        if (!rate.gt(0)) refuse("Enter the confirmed price per kg.");
        used = toMoney(bale.weightKg).times(rate).toDecimalPlaces(2);
      } else if (mode === "per_bale") {
        if (correction.unitPrice == null && !defaultPrice)
          refuse("Enter the agreed selling price per bale for this new article.");
        used = toMoney(correction.unitPrice ?? defaultPrice).toDecimalPlaces(2);
      } else refuse("Unknown pricing mode.");
      if (used.lt(0) || !toMoney(bale.weightKg).gt(0)) refuse("Invalid price or physical weight.");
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

    if (correction.action === "add") {
      await tx.insert(customerOrderBales).values({
        orderId: oid,
        baleId: bale.id,
        baleReference: bale.referenceNumber,
        locationId: bale.erpLocationId,
        weight: bale.weightKg,
        articleCode: article,
        baleName: name,
        baleNameAr: nameAr,
        priceUsed: used.toFixed(2),
        scannedBy: actor,
      });
      await tx.update(factoryBales).set({ status: "SOLD", updatedAt: new Date() }).where(eq(factoryBales.id, bale.id));
    } else {
      // A remove was already refused above unless the REF is on this invoice.
      const removed = existing!;
      await tx.insert(customerOrderBalesHistory).values({
        originalId: removed.id,
        orderId: oid,
        baleId: bale.id,
        baleReference: removed.baleReference,
        locationId: removed.locationId,
        weight: removed.weight,
        articleCode: removed.articleCode,
        baleName: removed.baleName,
        baleNameAr: removed.baleNameAr,
        priceUsed: removed.priceUsed,
        scannedBy: removed.scannedBy,
      });
      await tx.delete(customerOrderBales).where(eq(customerOrderBales.id, removed.id));
      await tx
        .update(factoryBales)
        .set({ status: "IN_STOCK", updatedAt: new Date() })
        .where(eq(factoryBales.id, bale.id));
      await tx.insert(customerOrderBaleRemovals).values({
        orderId: oid,
        baleId: bale.id,
        referenceNumber: removed.baleReference,
        articleCode: removed.articleCode,
        productName: removed.baleName,
        weightKg: removed.weight,
        removedByUserId: req.session.userId == null ? null : String(req.session.userId),
        removedByUsername: actor,
      });
      await reversePriorityAllocationForDeletedBaleTx(tx, {
        companyId: cid,
        baleId: bale.id,
        detachedOrderId: oid,
        actor,
        actorId: req.session.userId == null ? null : String(req.session.userId),
        reason,
      });
    }

    if (qty === 0 && line) await tx.delete(customerOrderLines).where(eq(customerOrderLines.id, line.id));
    else {
      const amounts = {
        qty,
        totalWeight: weight.toFixed(3),
        weightPerBale: weight.dividedBy(qty).toFixed(3),
        totalPrice: value.toFixed(2),
        pricePerBale: value.dividedBy(qty).toFixed(2),
        pricingMode: mode,
        pricePerKg: mode === "per_kg" ? rate.toFixed(6) : null,
      };
      if (line) await tx.update(customerOrderLines).set(amounts).where(eq(customerOrderLines.id, line.id));
      else
        await tx.insert(customerOrderLines).values({
          orderId: oid,
          articleCode: article,
          baleName: name,
          baleNameAr: nameAr,
          ...amounts,
        });
    }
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
    await writeAuditEvent(
      {
        userId: req.session.userId ?? undefined,
        username: req.session.username ?? undefined,
        companyId: cid,
        action: "update",
        tableName: "customer_orders",
        recordId: oid,
        recordIdentifier: "Invoice " + order.invoiceNumber,
        changes: {
          reference: {
            old: correction.action === "remove" ? bale.referenceNumber : null,
            new: correction.action === "add" ? bale.referenceNumber : null,
          },
          reason: { old: null, new: reason },
          total: { old: original.toFixed(2), new: toMoney(document.grandTotal).toFixed(2) },
        },
      },
      tx
    );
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
