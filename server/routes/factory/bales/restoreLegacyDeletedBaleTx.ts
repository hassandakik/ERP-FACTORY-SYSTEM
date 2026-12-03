import { and, eq, isNull, not, inArray, sql } from "drizzle-orm";
import { factoryBales, factoryPhysicalBaleDeletions, customerOrderBales, customerOrders } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { writeAuditEvent } from "../../../services/audit/auditService";
import { recordFactoryStockValueEventTx } from "../../../services/factory/factoryStockValueEvents";
import { BaleStatusChangeRefusal } from "../../../services/factory/baleStatusPolicy";
import { assertNotOnFinalizedOrderTx } from "./baleStatusWriteGuards";

type LegacyBale = Pick<
  typeof factoryBales.$inferSelect,
  "id" | "status" | "deletedAt" | "referenceNumber" | "totalCost" | "erpLocationId"
>;

/** Caller holds the company queue lock and the bale row lock. No ERP receipt
 * is created for a historical status-only deletion. */
export async function restoreLegacyDeletedBaleTx(
  tx: DbTransaction,
  companyId: number,
  bale: LegacyBale,
  actorId: string,
  actorName: string,
  reason?: string
) {
  const { id } = bale;
  const status = "IN_STOCK";
  if (bale.status !== "DELETED") {
    throw new BaleStatusChangeRefusal("Only a deleted bale can be restored to stock.", [
      { id, from: bale.status, to: status },
    ]);
  }
  await assertNotOnFinalizedOrderTx(tx, companyId, status, [id]);
  const [physicalDeletion] = await tx
    .select({ id: factoryPhysicalBaleDeletions.id })
    .from(factoryPhysicalBaleDeletions)
    .where(
      and(eq(factoryPhysicalBaleDeletions.companyId, companyId), eq(factoryPhysicalBaleDeletions.baleId, id))
    )
    .limit(1);
  const removalMovement = await tx.execute(sql`
    SELECT id FROM canonical_stock_movements
     WHERE company_id = ${companyId}
       AND source_type = 'factory_bale_removal'
       AND source_id = ${String(id)}
     LIMIT 1
  `);
  if (physicalDeletion || removalMovement.rows.length) {
    throw new BaleStatusChangeRefusal(
      "This bale was physically removed from inventory. Restore it through a supervised stock re-entry, not a status change.",
      [{ id, from: bale.status, to: status }]
    );
  }
  // An unlocated bale cannot be reconciled to its existing ERP stock.
  if (!bale.erpLocationId) {
    throw new BaleStatusChangeRefusal(
      "This deleted bale has no stock location. Reconcile its original stock entry before restoring it.",
      [{ id, from: bale.status, to: status }]
    );
  }
  const [activeOrder] = await tx
    .select({ id: customerOrderBales.id })
    .from(customerOrderBales)
    .innerJoin(customerOrders, eq(customerOrderBales.orderId, customerOrders.id))
    .where(
      and(
        eq(customerOrderBales.baleId, id),
        eq(customerOrders.companyId, companyId),
        isNull(customerOrders.deletedAt),
        not(inArray(customerOrders.status, ["CANCELLED"]))
      )
    )
    .limit(1);
  if (activeOrder) {
    throw new BaleStatusChangeRefusal(
      "This deleted bale is linked to an active customer order. Resolve the order before restoring the bale.",
      [{ id, from: bale.status, to: status }]
    );
  }
  const [restored] = await tx
    .update(factoryBales)
    .set({ status: "IN_STOCK", deletedAt: null, updatedAt: new Date() })
    .where(
      and(eq(factoryBales.id, id), eq(factoryBales.companyId, companyId), eq(factoryBales.status, "DELETED"))
    )
    .returning({ id: factoryBales.id, status: factoryBales.status });
  if (!restored) return null;
  // Finished-goods value reappears; the ERP location inventory was
  // never debited and MUST NOT receive another quantity movement.
  await recordFactoryStockValueEventTx(tx, {
    companyId,
    kind: "WASTE",
    amount: toMoney(bale.totalCost ?? 0),
    sourceType: "factory-bale-legacy-status-restore",
    sourceId: id,
  });
  await writeAuditEvent(
    {
      userId: actorId,
      username: actorName,
      companyId,
      action: "update",
      tableName: "factory_bales",
      recordId: id,
      recordIdentifier: bale.referenceNumber || `Bale #${id}`,
      changes: {
        status: { old: "DELETED", new: "IN_STOCK" },
        deletedAt: { old: bale.deletedAt, new: null },
        source: { new: "legacy-status-only-restore; ERP inventory unchanged" },
        ...(reason ? { reason: { new: reason } } : {}),
      },
    },
    tx
  );
  return restored;
}
