import { db } from "../../../db";
import { factoryBaleProductionAttributions } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { correctFactoryBalesTx } from "../factory-stock-writes/factoryBaleDetailWrites";

interface AssignWorkerToBalesInput {
  numericWorkerId: number;
  worker: { fullName: string };
  companyId: number;
  numericIds: number[];
}

export function assignWorkerToBales({ numericWorkerId, worker, companyId, numericIds }: AssignWorkerToBalesInput) {
  return db.transaction(async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
    const updatedBales = await correctFactoryBalesTx(
      tx,
      { companyId, baleIds: numericIds },
      { finalizedBy: numericWorkerId, workerName: worker.fullName }
    );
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
