import type { DbTransaction } from "../../db";
import { customerOrderBales, factoryBales } from "@shared/schema";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";

/** Release physical allocations only when no other live order owns the bale. */
export async function releaseDeletedOrderBales(tx: DbTransaction, companyId: number, orderId: number) {
  // Soft-delete: release bales back to stock so they can be re-sold,
  // but preserve order/lines/charges/bale links so the order can be
  // restored from Settings → Deleted Items (note: bales currently in
  // stock will need to be re-reserved manually after restore).
  const bales = await tx
    .select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .where(eq(customerOrderBales.orderId, orderId));
  const baleIds = [
    ...new Set(bales.map((b) => b.baleId).filter((id): id is number => Number.isSafeInteger(id) && id > 0)),
  ];
  // A soft-deleted loading is no longer an active allocation. Release its
  // physical bales, but never make a bale available when a different
  // non-deleted order still owns it (e.g. an already verified invoice).
  if (baleIds.length > 0) {
    await tx
      .update(factoryBales)
      .set({ status: "IN_STOCK", updatedAt: new Date() })
      .where(
        and(
          eq(factoryBales.companyId, companyId),
          isNull(factoryBales.deletedAt),
          inArray(factoryBales.id, baleIds),
          sql`NOT EXISTS (
        SELECT 1 FROM customer_order_bales cob
        JOIN customer_orders co ON co.id = cob.order_id
        WHERE cob.bale_id = ${factoryBales.id}
          AND co.company_id = ${companyId}
          AND co.id <> ${orderId}
          AND co.deleted_at IS NULL
          AND co.status <> 'CANCELLED'
      )`
        )
      );
  }
}
