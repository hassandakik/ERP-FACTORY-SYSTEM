import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import {
  customerOrderBales,
  customerOrderBalesHistory,
  customerOrderBaleRemovals,
  customerOrderLines,
  customerOrders,
} from "@shared/schema";
import { db } from "../../../../db";
import { toMoney } from "../../../../lib/money";
import { freezeCanonicalInvoiceDocument } from "../../../../services/invoice-document/factoryInvoiceDocumentService";
import { writeAuditEvent } from "../../../../services/audit/auditService";
import { reversePriorityAllocationForDeletedBaleTx } from "../../../../services/factory/customer-orders/priority-auto-allocation/priorityAutoAllocation";
import {
  syncOrderTotalsTx,
  recalculateFinalizedOrderChargesTx,
} from "../../../../services/factory/customer-orders/shared/orderChargeLedger";
import { syncLoadingStartedDaybookTotal } from "../../../../services/factory/customer-orders/loadingDaybookAmount";
import { company, id } from "./registerFinalizedReturnReadRoutes";

import {
  lockCorrectionInputsTx,
  refuse,
  type Correction,
} from "../../../../services/factory/customer-orders/bale-scanning/finalized-reference-eligibility";
import { priceCorrectionTx } from "../../../../services/factory/customer-orders/bale-scanning/finalized-reference-pricing";
import { transitionFactoryBalesTx } from "../../../../services/factory/factoryStockState";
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
    const inputs = await lockCorrectionInputsTx(tx, cid, oid, expected, correction);
    const { order, original, bale, locationId, assignments, existing } = inputs;
    const { article, line, mode, rate, used, name, nameAr, qty, weight, value } = await priceCorrectionTx(tx, inputs);
    if (correction.action === "add") {
      await tx.insert(customerOrderBales).values({
        orderId: oid,
        baleId: bale.id,
        baleReference: bale.referenceNumber,
        locationId,
        weight: bale.weightKg,
        articleCode: article,
        baleName: name,
        baleNameAr: nameAr,
        priceUsed: used.toFixed(2),
        scannedBy: actor,
      });
      await transitionFactoryBalesTx(tx, { companyId: cid, baleIds: [bale.id], toStatus: "SOLD" });
    } else {
      if (!existing) refuse("REF no longer belongs to this invoice.");
      await tx.insert(customerOrderBalesHistory).values({
        originalId: existing.id,
        orderId: oid,
        baleId: bale.id,
        baleReference: existing.baleReference,
        locationId: existing.locationId,
        weight: existing.weight,
        articleCode: existing.articleCode,
        baleName: existing.baleName,
        baleNameAr: existing.baleNameAr,
        priceUsed: existing.priceUsed,
        scannedBy: existing.scannedBy,
      });
      await tx.delete(customerOrderBales).where(eq(customerOrderBales.id, existing.id));
      await transitionFactoryBalesTx(tx, { companyId: cid, baleIds: [bale.id], toStatus: "IN_STOCK" });
      await tx.insert(customerOrderBaleRemovals).values({
        orderId: oid,
        baleId: bale.id,
        referenceNumber: existing.baleReference,
        articleCode: existing.articleCode,
        productName: existing.baleName,
        weightKg: existing.weight,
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
    const auditReferenceCorrection = () =>
      writeAuditEvent(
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
    await auditReferenceCorrection();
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
