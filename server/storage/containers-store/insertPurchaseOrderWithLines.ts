// Extracted from ./purchase-orders.ts
import { type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import type { PurchaseOrder, InsertPurchaseOrder, InsertPOLineItem } from "@shared/schema";
import { sumMoney, toMoney } from "../../lib/money";
import { syncPurchaseOrderGitTx } from "../../services/accounting/perpetualInventory/stockReceipts";

type PoChargeFields = Pick<
  PurchaseOrder,
  "freight" | "surcharge" | "fumigation" | "documentCharges" | "discount" | "otherCharges"
>;

/** A PO's charges net of its discount, exactly. */
export const poChargesOf = (po: PoChargeFields) =>
  sumMoney([po.freight, po.surcharge, po.fumigation, po.documentCharges, po.otherCharges]).minus(toMoney(po.discount));

export async function insertPurchaseOrderWithLines(
  tx: DbTransaction,
  po: InsertPurchaseOrder,
  nativeLines: Array<Omit<InsertPOLineItem, "poId">> | undefined
) {
  const [created] = await tx.insert(schema.purchaseOrders).values(po).returning();
  if (nativeLines !== undefined) {
    if (
      String(po.currency ?? "").toUpperCase() !== "ZMW" ||
      !Number.isSafeInteger(po.nativeLineCount) ||
      nativeLines.length !== po.nativeLineCount ||
      nativeLines.length === 0
    ) {
      throw new Error("Native purchase line set is incomplete");
    }
    // Source-controlled quantities, foreign prices and historical base
    // totals commit together with the PO and both company journals.
    const nativeTotal = sumMoney(nativeLines.map((line) => line.nativeLineTotal));
    const baseTotal = sumMoney(nativeLines.map((line) => line.lineTotal));
    if (
      nativeLines.some(
        (line) => line.nativeRate == null || line.nativeLineTotal == null || toMoney(line.quantity).lte(0)
      ) ||
      !nativeTotal.eq(toMoney(po.nativeItemsTotal)) ||
      !baseTotal.eq(toMoney(po.itemsTotal))
    ) {
      throw new Error("Native PO line values do not reconcile to stored historic USD costs");
    }
    await tx.insert(schema.poLineItems).values(
      nativeLines.map((line) => ({
        ...line,
        poId: created.id,
      }))
    );
  }

  if (po.voucherId) {
    // Perpetual inventory (wave 8.2): the PO's cost moves to goods in transit.
    if (created.companyId) await syncPurchaseOrderGitTx(tx, created.companyId, created.id);
    return { done: true as const, value: created };
  }

  // The voucher is built from the row as stored (numeric(20, 2) columns), so it
  // agrees with the PO to the cent whatever precision the input carried.
  const poFreight = toMoney(created.freight);
  const poTotal = toMoney(created.itemsTotal).plus(poChargesOf(created));
  return { done: false as const, created, poFreight, poTotal };
}
