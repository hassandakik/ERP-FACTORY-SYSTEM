import { db } from "../../../db";
import { factoryBales, factoryBaleProductionAttributions } from "@shared/schema";
import { and, eq } from "drizzle-orm";

interface AssignBaleWorkerInput {
  numericWorkerId: number;
  worker: { fullName: string };
  id: number;
  companyId: number;
}

export function assignBaleWorker({ numericWorkerId, worker, id, companyId }: AssignBaleWorkerInput) {
  return db.transaction(async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
    const [updatedBale] = await tx
      .update(factoryBales)
      .set({ finalizedBy: numericWorkerId, workerName: worker.fullName, updatedAt: new Date() })
      .where(and(eq(factoryBales.id, id), eq(factoryBales.companyId, companyId)))
      .returning();
    if (!updatedBale) return null;

    // A worker-only correction must not silently move production between
    // teams. Preserve the position snapshot, but keep the worker snapshot
    // synchronized for Stock Entry bales that have attribution records.
    await tx
      .update(factoryBaleProductionAttributions)
      .set({ workerId: numericWorkerId, workerNameSnapshot: worker.fullName })
      .where(
        and(
          eq(factoryBaleProductionAttributions.companyId, companyId),
          eq(factoryBaleProductionAttributions.baleId, id)
        )
      );
    return updatedBale;
  });
}
