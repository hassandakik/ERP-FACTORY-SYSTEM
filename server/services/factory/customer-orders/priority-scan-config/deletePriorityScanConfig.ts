import { db } from "../../../../db";
import { and, eq } from "drizzle-orm";
import { loadActivePriorityRows, rewriteActivePriorityQueue } from "../priority-scan-queue/priorityScanQueue";
import { customerOrderPriorityScanConfigs } from "@shared/schema";
import { lockCompany } from "../../../../lib/companyLocks";

interface DeletePriorityScanConfigInput {
  companyId: number;
  orderId: number;
  actorId: string | null;
  actorName: string;
}

export function deletePriorityScanConfig({ companyId, orderId, actorId, actorName }: DeletePriorityScanConfigInput) {
  return db.transaction(async (tx) => {
    await lockCompany(tx, "priorityScan", companyId);

    const activeRows = await loadActivePriorityRows(tx, companyId);
    const targetWasActive = activeRows.some((row) => row.orderId === orderId);

    const deleted = await tx
      .delete(customerOrderPriorityScanConfigs)
      .where(
        and(
          eq(customerOrderPriorityScanConfigs.companyId, companyId),
          eq(customerOrderPriorityScanConfigs.orderId, orderId)
        )
      )
      .returning({ id: customerOrderPriorityScanConfigs.id });

    if (targetWasActive) {
      const remainingIds = activeRows.filter((row) => row.orderId !== orderId).map((row) => row.id);
      await rewriteActivePriorityQueue(tx, companyId, remainingIds, actorId, actorName);
    }

    return deleted.length > 0;
  });
}
