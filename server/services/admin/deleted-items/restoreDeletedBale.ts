import { db } from "../../../db";
import { sql, and, eq } from "drizzle-orm";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../../factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { factoryBales } from "@shared/schema";
import { firstRow } from "../../../lib/queryResult";

interface RestoreDeletedBaleInput {
  companyId: number;
  itemId: number;
}

export function restoreDeletedBale({ companyId, itemId }: RestoreDeletedBaleInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${companyId})`);
    const [bale] = await tx
      .select({
        id: factoryBales.id,
        deletedAt: factoryBales.deletedAt,
      })
      .from(factoryBales)
      .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, itemId)))
      .limit(1);
    if (!bale) return "missing";
    if (!bale.deletedAt) return "already-active";

    // Physical stock removals have already debited ERP inventory and
    // appended canonical journal evidence. Simply clearing deletedAt
    // would create a bale without inventory. It needs a controlled
    // re-entry with a new receipt and audit workflow instead.
    const removal =
      firstRow(
        await tx.execute(sql`
    SELECT id FROM factory_physical_bale_deletions
     WHERE company_id = ${companyId} AND bale_id = ${itemId}
     LIMIT 1
  `)
      ) ||
      firstRow(
        await tx.execute(sql`
    SELECT id FROM canonical_stock_movements
     WHERE company_id = ${companyId}
       AND source_type = 'factory_bale_removal'
       AND source_id = ${String(itemId)}
     LIMIT 1
  `)
      );
    if (removal) return "requires-reentry";
    await tx
      .update(factoryBales)
      .set({ deletedAt: null, status: "IN_STOCK", updatedAt: new Date() })
      .where(and(eq(factoryBales.id, itemId), eq(factoryBales.companyId, companyId)));
    return "restored";
  });
}
