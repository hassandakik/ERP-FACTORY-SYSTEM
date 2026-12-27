import { db } from "../../../db";
import { customerDispatchBatches, customerDispatchTruckRides } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";
import { sqlArray } from "../../../lib/sqlArray";

interface DeleteDispatchBatchInput {
  batchId: number;
  companyId: number;
}

export function deleteDispatchBatch({ batchId, companyId }: DeleteDispatchBatchInput) {
  return db.transaction(async (tx) => {
    const [batch] = await tx
      .select()
      .from(customerDispatchBatches)
      .where(and(eq(customerDispatchBatches.id, batchId), eq(customerDispatchBatches.companyId, companyId)));
    if (!batch) throw new Error("Batch not found");
    if (batch.status === "INVOICED") throw new Error("Cannot cancel an invoiced batch");
    if (batch.status === "CANCELLED") throw new Error("Batch already cancelled");

    // Return all reserved bales to IN_STOCK
    const activeBaleIds = await tx.execute(sql`
          SELECT bale_id FROM customer_dispatch_bale_scans
          WHERE batch_id = ${batchId} AND company_id = ${companyId} AND removed_at IS NULL
        `);
    const ids = resultRows(activeBaleIds).map((r) => Number(r.bale_id));
    if (ids.length > 0) {
      // sqlArray, not a bare array: Drizzle renders a bare JS array as
      // tuple syntax, which ANY() rejects outright — so this statement used
      // to throw for every batch that had a bale on it, which is every
      // batch worth cancelling.
      await tx.execute(sql`
            UPDATE factory_bales SET status = 'IN_STOCK', updated_at = now()
            WHERE id = ANY(${sqlArray(ids)}) AND status = 'RESERVED_FOR_DISPATCH'
          `);
    }

    // Cancel all rides
    await tx
      .update(customerDispatchTruckRides)
      .set({ status: "CANCELLED", updatedAt: new Date() })
      .where(and(eq(customerDispatchTruckRides.batchId, batchId), eq(customerDispatchTruckRides.companyId, companyId)));

    // Mark batch cancelled
    await tx
      .update(customerDispatchBatches)
      .set({ status: "CANCELLED", cancelledAt: new Date(), updatedAt: new Date() })
      .where(and(eq(customerDispatchBatches.id, batchId), eq(customerDispatchBatches.companyId, companyId)));
  });
}
