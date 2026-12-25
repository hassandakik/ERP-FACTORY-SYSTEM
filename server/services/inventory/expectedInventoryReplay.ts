import {
  containerOffloads,
  containers,
  containerOffloadItems,
  purchaseOrders,
  poLineItems,
  stockTransferVouchers,
  vouchers,
  stockTransferItems,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
  salesItems,
  creditNoteItems,
} from "@shared/schema";
import { eq, and, isNull, isNotNull, or } from "drizzle-orm";
import { db } from "../../db";
import { toInventoryDecimal, multiplyInventoryValues } from "../../lib/inventoryMath";
import type { AddToExpected } from "../../routes/admin/repair/rebuild-inventoryHelpers";

/** Received stock: a container's offload lines, or its purchase order lines when it was offloaded without any. */
export async function replayOffloads(companyId: number, addToExpected: AddToExpected) {
  const allOffloads = await db
    .select({
      offloadId: containerOffloads.id,
      locationId: containerOffloads.locationId,
      containerId: containerOffloads.containerId,
    })
    .from(containerOffloads)
    .innerJoin(containers, eq(containers.id, containerOffloads.containerId))
    .where(eq(containers.companyId, companyId));

  const applyOffloads = async () => {
    for (const offload of allOffloads) {
      const offloadItems = await db
        .select()
        .from(containerOffloadItems)
        .where(eq(containerOffloadItems.offloadId, offload.offloadId));

      if (offloadItems.length > 0) {
        const applyOffloadItems = () => {
          for (const item of offloadItems) {
            const qty = toInventoryDecimal(item.quantity);
            if (!qty.isZero()) addToExpected(offload.locationId, item.stockItemId, qty, item.totalValue);
          }
        };
        applyOffloadItems();
        continue;
      }
      const pos = await db.select().from(purchaseOrders).where(eq(purchaseOrders.containerId, offload.containerId));
      for (const po of pos) {
        const lineItems = await db.select().from(poLineItems).where(eq(poLineItems.poId, po.id));
        for (const li of lineItems) {
          const qty = toInventoryDecimal(li.quantity);
          if (!qty.isZero()) addToExpected(offload.locationId, li.stockItemId, qty, li.lineTotal);
        }
      }
    }
  };
  await applyOffloads();
}

/** Live stock transfers: out of each line's source and into the destination. */
export async function replayTransfers(companyId: number, addToExpected: AddToExpected) {
  const activeTransfers = await db
    .select({
      stId: stockTransferVouchers.id,
      sourceLocationId: stockTransferVouchers.sourceLocationId,
      destinationLocationId: stockTransferVouchers.destinationLocationId,
    })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
    .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)));

  const applyTransfers = async () => {
    for (const transfer of activeTransfers) {
      const items = await db.select().from(stockTransferItems).where(eq(stockTransferItems.transferId, transfer.stId));
      for (const item of items) {
        const qty = toInventoryDecimal(item.quantity);
        if (qty.isZero()) continue;
        const value = multiplyInventoryValues(qty, item.rate);
        const srcLoc = item.sourceLocationId || transfer.sourceLocationId;
        if (srcLoc) addToExpected(srcLoc, item.stockItemId, qty.negated(), value.negated());
        addToExpected(transfer.destinationLocationId, item.stockItemId, qty, value);
      }
    }
  };
  await applyTransfers();
}

/** Live adjustments: consumption takes stock out, production puts it in, anything else keeps its sign. */
export async function replayAdjustments(companyId: number, addToExpected: AddToExpected) {
  const activeAdjustments = await db
    .select({
      adjId: stockAdjustmentVouchers.id,
      locationId: stockAdjustmentVouchers.locationId,
      adjustmentType: stockAdjustmentVouchers.adjustmentType,
    })
    .from(stockAdjustmentVouchers)
    .innerJoin(vouchers, eq(vouchers.id, stockAdjustmentVouchers.voucherId))
    .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)));

  const applyAdjustments = async () => {
    for (const adj of activeAdjustments) {
      const items = await db
        .select()
        .from(stockAdjustmentItems)
        .where(eq(stockAdjustmentItems.adjustmentId, adj.adjId));
      for (const item of items) {
        let qty = toInventoryDecimal(item.quantity);
        if (adj.adjustmentType === "Consumption") qty = qty.abs().negated();
        else if (adj.adjustmentType === "Production") qty = qty.abs();
        if (!qty.isZero())
          addToExpected(adj.locationId, item.stockItemId, qty, multiplyInventoryValues(qty, item.rate));
      }
    }
  };
  await applyAdjustments();
}

/** Live sales leave their location at cost. */
export async function replaySales(companyId: number, addToExpected: AddToExpected) {
  const activeSalesVouchers = await db
    .select({ vId: vouchers.id, locationId: vouchers.locationId })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.voucherType, "Sales"),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
        isNotNull(vouchers.locationId)
      )
    );

  for (const sale of activeSalesVouchers) {
    if (!sale.locationId) continue;
    const items = await db.select().from(salesItems).where(eq(salesItems.voucherId, sale.vId));
    for (const item of items) {
      const qty = toInventoryDecimal(item.quantity);
      if (!qty.isZero()) {
        addToExpected(
          sale.locationId,
          item.stockItemId,
          qty.negated(),
          multiplyInventoryValues(qty, item.costPrice).negated()
        );
      }
    }
  }
}

/** Credit notes bring stock back and debit notes send it out. */
export async function replayCreditAndDebitNotes(companyId: number, addToExpected: AddToExpected) {
  const activeCreditDebitVouchers = await db
    .select({ vId: vouchers.id, voucherType: vouchers.voucherType })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        or(eq(vouchers.voucherType, "Credit Note"), eq(vouchers.voucherType, "Debit Note")),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false)
      )
    );

  const applyCreditDebitNotes = async () => {
    for (const note of activeCreditDebitVouchers) {
      const items = await db.select().from(creditNoteItems).where(eq(creditNoteItems.voucherId, note.vId));
      for (const item of items) {
        const qty = toInventoryDecimal(item.quantity);
        if (qty.isZero()) continue;
        const value = multiplyInventoryValues(qty, item.inventoryCost || item.rate);
        if (note.voucherType === "Credit Note") addToExpected(item.locationId, item.stockItemId, qty, value);
        else addToExpected(item.locationId, item.stockItemId, qty.negated(), value.negated());
      }
    }
  };
  await applyCreditDebitNotes();
}
