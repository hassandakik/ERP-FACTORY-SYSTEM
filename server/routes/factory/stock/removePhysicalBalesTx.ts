// Extracted from ./physicalBaleDeletion.ts
import { and, eq, isNull } from "drizzle-orm";
import {
  customerOrderBaleRemovals,
  customerOrderBales,
  customerOrders,
  factoryBaleProducts,
  factoryBales,
  factoryDailyBaleScans,
  factoryPhysicalBaleDeletions,
  inventory,
  stockItems,
} from "@shared/schema";
import { adjustInventory } from "../../../inventoryHelper";
import { toMoney } from "../../../lib/money";
import { createDatabaseStockMovementAdapter } from "../../../services/inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../../services/inventory/stockMovementIntegrityService";
import { reversePriorityAllocationForDeletedBaleTx } from "../customer-orders/priority-auto-allocation/priorityAutoAllocation";
import { type PriorityScanTransaction } from "../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import type { prepareBalesForPhysicalDeletionTx } from "./prepareBalesForPhysicalDeletionTx";
import { liveOrderLink, PhysicalBaleDeletionError } from "./prepareBalesForPhysicalDeletionTx";
import { baleRemovalKey, inspectBaleRemovalCyclesTx } from "../../../services/factory/stock/baleRemovalCycles";
import { defined } from "@shared/defined";

const movementAdapter = createDatabaseStockMovementAdapter();

export type DeletedPhysicalBale = typeof factoryBales.$inferSelect;

/**
 * Statuses whose bale is still counted in ERP location inventory. Stock Entry
 * receives +1 at IN_STOCK; loading scans (V5 stays IN_STOCK, legacy flips to
 * RESERVED_FOR_ORDER) never deduct. REPACKED bales handed their stock to the
 * replacement bale and PRESSED bales were never received.
 */
const ERP_COUNTED_STATUSES = new Set(["IN_STOCK", "RESERVED_FOR_ORDER"]);

/** Refuses removal of bales in a verified/finalized loading, lost, sold/dispatched or dispatch-batched bales. */
function assertBalePhysicallyRemovable(links: Array<{ status: string }>, status: string): void {
  if (links.some((link) => !["DRAFT", "LOADING"].includes(link.status))) {
    throw new PhysicalBaleDeletionError(
      "Cannot physically delete a bale in a verified or finalized loading. Use the approved financial reversal first."
    );
  }
  if (status === "LOST") {
    throw new PhysicalBaleDeletionError(
      "Recover the lost bale before using Stock Removal. Lost stock is not a write-off."
    );
  }
  if (["SOLD", "DISPATCHED"].includes(status)) {
    throw new PhysicalBaleDeletionError(
      "Cannot physically delete a sold/dispatched bale. Use the controlled return process first."
    );
  }
  if (status === "RESERVED_FOR_DISPATCH") {
    throw new PhysicalBaleDeletionError(
      "Cannot physically delete a bale scanned into a dispatch batch. Remove it from the batch first."
    );
  }
}

export async function removePhysicalBalesTx(
  {
    baleIds,
    original,
    companyId,
    actorName,
    actorId,
    reason,
  }: Pick<
    Awaited<ReturnType<typeof prepareBalesForPhysicalDeletionTx>>,
    "baleIds" | "original" | "companyId" | "actorName" | "actorId" | "reason"
  >,
  tx: PriorityScanTransaction
) {
  const affectedOrderIds = new Set<number>();
  const inventoryEffects = new Map<number, boolean>();
  const removed: DeletedPhysicalBale[] = [];
  // Preserve caller order; lock the customer/proforma through the reversal
  // service before taking a bale row lock (same hierarchy as Priority Scan).
  for (const baleId of baleIds) {
    const originalBale = defined(
      original.find((b) => b.id === baleId),
      "prepared bale for physical deletion"
    );
    const links = await tx
      .select({
        orderId: customerOrderBales.orderId,
        status: customerOrders.status,
      })
      .from(customerOrderBales)
      .innerJoin(customerOrders, eq(customerOrders.id, customerOrderBales.orderId))
      .where(and(eq(customerOrderBales.baleId, baleId), liveOrderLink(companyId)));
    assertBalePhysicallyRemovable(links, originalBale.status);

    // Remove all live loading links, recalculate totals, mark historic Priority
    // Scan allocations reversed and reopen satisfied priorities as required.
    const affected = await reversePriorityAllocationForDeletedBaleTx(tx, {
      companyId,
      baleId,
      actor: actorName,
      actorId,
      reason,
      deferQueueRecovery: true,
    });
    for (const orderId of affected) affectedOrderIds.add(orderId);

    if (links.length > 0) {
      await tx.insert(customerOrderBaleRemovals).values(
        links.map((link) => ({
          orderId: link.orderId,
          baleId,
          referenceNumber: originalBale.referenceNumber,
          articleCode: originalBale.articleCode || null,
          productName: originalBale.productName || null,
          weightKg: originalBale.weightKg,
          removedByUserId: actorId,
          removedByUsername: actorName,
        }))
      );
    }

    const [locked] = await tx
      .select()
      .from(factoryBales)
      .where(and(eq(factoryBales.id, baleId), eq(factoryBales.companyId, companyId)))
      .for("update");
    const validateLockedBale = () => {
      if (!locked || !!locked.deletedAt || ["DELETED", "REMOVED"].includes(locked.status)) {
        throw new PhysicalBaleDeletionError("Bale was already removed. No additional stock reversal was made.");
      }
      if (locked.status !== originalBale.status || locked.erpLocationId !== originalBale.erpLocationId) {
        throw new PhysicalBaleDeletionError("Bale stock status or location changed during removal; retry.");
      }
    };
    validateLockedBale();

    const history = await tx
      .select({ id: factoryPhysicalBaleDeletions.id })
      .from(factoryPhysicalBaleDeletions)
      .where(
        and(eq(factoryPhysicalBaleDeletions.companyId, companyId), eq(factoryPhysicalBaleDeletions.baleId, baleId))
      );
    const cycles = await inspectBaleRemovalCyclesTx(tx, companyId, baleId);
    const checkCycles = () => {
      if (!cycles.valid || cycles.open.length || history.length !== cycles.removals.length) {
        throw new PhysicalBaleDeletionError(
          `Bale ${locked.referenceNumber} has an unresolved stock removal. Reconcile it before deleting again.`
        );
      }
    };
    checkCycles();
    const [deletion] = await tx
      .insert(factoryPhysicalBaleDeletions)
      .values({
        companyId,
        baleId,
        referenceNumber: locked.referenceNumber,
        previousStatus: locked.status,
        originalLocationId: locked.erpLocationId,
        removedByUserId: actorId,
        removedByName: actorName,
        reason,
      })
      .returning({ id: factoryPhysicalBaleDeletions.id });
    if (!deletion) throw new Error("Unable to record bale deletion cycle");

    // V5 linked bales remain physically IN_STOCK, even though the customer
    // loading counts them. There must be ONE ERP decrement per physical bale.
    let erpInventoryAdjusted = false;
    if (ERP_COUNTED_STATUSES.has(locked.status) && locked.erpLocationId) {
      // Same stock item code Stock Entry used for the receipt.
      const removeCountedStock = async (erpLocationId: number) => {
        const [product] = locked.productId
          ? await tx
              .select({
                articleCode: factoryBaleProducts.articleCode,
                code: factoryBaleProducts.code,
              })
              .from(factoryBaleProducts)
              .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.id, locked.productId)))
              .limit(1)
          : [];
        const itemCode = locked.productId
          ? product?.articleCode || product?.code
          : locked.articleCode || locked.baleCode;
        const [item] = itemCode
          ? await tx
              .select({ id: stockItems.id })
              .from(stockItems)
              .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, itemCode)))
              .limit(1)
          : [];
        const [balance] = item
          ? await tx
              .select({ averageRate: inventory.averageRate })
              .from(inventory)
              .where(
                and(
                  eq(inventory.companyId, companyId),
                  eq(inventory.locationId, erpLocationId),
                  eq(inventory.stockItemId, item.id)
                )
              )
              .limit(1)
          : [];
        // Stock Entry skips the receipt when a product has no stock item code
        // and imports may never have created a balance. Such a bale was never
        // counted, so deleting it has no ERP effect (recorded in the daybook).
        if (item && balance) {
          const unitCost = calculateUnitCost(balance);
          // Each new removal cycle has a distinct key. An existing key for this
          // cycle still refuses a duplicate stock debit.
          const movement = await postStockMovementTx(
            tx,
            {
              companyId,
              stockItemId: item.id,
              kind: "adjustment",
              quantity: "1",
              unitCost,
              fromLocationId: erpLocationId,
              occurredAt: new Date().toISOString(),
              source: getSource(baleId, companyId, history, deletion),
              actor: { userId: actorId, username: actorName, reason },
              allowNegativeStock: true,
            },
            movementAdapter
          );
          if (movement.idempotent) {
            throw new PhysicalBaleDeletionError(
              `Bale ${locked.referenceNumber} already has a stock removal recorded. Reconcile it before deleting again.`
            );
          }
          await adjustInventory(tx, erpLocationId, item.id, -1, companyId);
          erpInventoryAdjusted = true;
        }
      };
      await removeCountedStock(locked.erpLocationId);
    }
    validateInventoryHistory(history, erpInventoryAdjusted, inventoryEffects, baleId);

    // The daily scan table is an active count of produced/scanned bales. The
    // permanent Priority Scan history remains untouched except for reversal
    // metadata, so no evidence of the original allocation is lost.
    await tx
      .delete(factoryDailyBaleScans)
      .where(
        and(
          eq(factoryDailyBaleScans.companyId, String(companyId)),
          eq(factoryDailyBaleScans.referenceNumber, locked.referenceNumber)
        )
      );

    const now = new Date();
    const [updated] = await tx
      .update(factoryBales)
      .set({ status: "DELETED", deletedAt: now, updatedAt: now })
      .where(and(eq(factoryBales.id, baleId), eq(factoryBales.companyId, companyId), isNull(factoryBales.deletedAt)))
      .returning();
    if (!updated) throw new PhysicalBaleDeletionError("Bale deletion conflicted with another stock operation");
    removed.push(updated);
  }
  return { affectedOrderIds, inventoryEffects, removed };
}

function validateInventoryHistory(
  history: { id: number }[],
  erpInventoryAdjusted: boolean,
  inventoryEffects: Map<number, boolean>,
  baleId: number
) {
  if (history.length && !erpInventoryAdjusted) {
    throw new PhysicalBaleDeletionError("Previously restored bale has no verifiable ERP stock balance for removal.");
  }
  inventoryEffects.set(baleId, erpInventoryAdjusted);
}

function calculateUnitCost(balance: { averageRate: string }) {
  const rawCost = toMoney(balance.averageRate || 0);
  const unitCost = rawCost.isNegative() ? "0" : rawCost.toString();
  return unitCost;
}

function getSource(baleId: number, companyId: number, history: { id: number }[], deletion: { id: number }) {
  return {
    sourceType: "factory_bale_removal",
    sourceId: String(baleId),
    idempotencyKey: baleRemovalKey(companyId, baleId, history.length ? deletion.id : undefined),
  };
}
