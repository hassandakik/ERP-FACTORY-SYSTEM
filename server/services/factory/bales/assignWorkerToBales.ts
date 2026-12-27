import { db } from "../../../db";
import { factoryBales, factoryBaleProductionAttributions } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";

interface AssignWorkerToBalesInput {
  numericWorkerId: number;
  worker: { fullName: string };
  companyId: number;
  numericIds: number[];
}

export function assignWorkerToBales({ numericWorkerId, worker, companyId, numericIds }: AssignWorkerToBalesInput) {
  return db.transaction(async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
    const updatedBales = await tx
      .update(factoryBales)
      .set({ finalizedBy: numericWorkerId, workerName: worker.fullName, updatedAt: new Date() })
      .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.id, numericIds)))
      .returning({ id: factoryBales.id });
    const ids = updatedBales.map((bale) => bale.id);
    if (ids.length > 0) {
      await tx
        .update(factoryBaleProductionAttributions)
        .set({ workerId: numericWorkerId, workerNameSnapshot: worker.fullName })
        .where(
          and(
            eq(factoryBaleProductionAttributions.companyId, companyId),
            inArray(factoryBaleProductionAttributions.baleId, ids)
          )
        );
    }
    return ids;
  });
}
