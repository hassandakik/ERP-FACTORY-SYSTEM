/** The worker advance and deduction lists, each as a page of rows and a total for sendBoundedList. */
import { desc, inArray, type SQL } from "drizzle-orm";
import { factoryWorkerAdvances, factoryWorkerDeductions, factoryWorkers } from "@shared/schema";
import { db } from "../../db";

export function advanceList(scope: SQL | undefined) {
  return {
    count: () => db.$count(factoryWorkerAdvances, scope),
    rows: async (limit: number, offset: number) => {
      const advances = await db
        .select()
        .from(factoryWorkerAdvances)
        .where(scope)
        .orderBy(desc(factoryWorkerAdvances.advanceDate), desc(factoryWorkerAdvances.id))
        .limit(limit)
        .offset(offset);

      const workerIds = [...new Set(advances.map((a) => a.workerId))];
      let workerMap: Record<number, string> = {};
      if (workerIds.length > 0) {
        const workers = await db
          .select({ id: factoryWorkers.id, fullName: factoryWorkers.fullName })
          .from(factoryWorkers)
          .where(inArray(factoryWorkers.id, workerIds));
        workerMap = Object.fromEntries(workers.map((w) => [w.id, w.fullName]));
      }

      return advances.map((a) => ({
        ...a,
        workerName: workerMap[a.workerId] || `Worker #${a.workerId}`,
      }));
    },
  };
}

export function workerAdvanceList(scope: SQL | undefined) {
  return {
    rows: (limit: number, offset: number) =>
      db
        .select()
        .from(factoryWorkerAdvances)
        .where(scope)
        .orderBy(desc(factoryWorkerAdvances.advanceDate), desc(factoryWorkerAdvances.id))
        .limit(limit)
        .offset(offset),
    count: () => db.$count(factoryWorkerAdvances, scope),
  };
}

export function workerDeductionList(scope: SQL | undefined) {
  return {
    rows: (limit: number, offset: number) =>
      db
        .select()
        .from(factoryWorkerDeductions)
        .where(scope)
        .orderBy(desc(factoryWorkerDeductions.createdAt), desc(factoryWorkerDeductions.id))
        .limit(limit)
        .offset(offset),
    count: () => db.$count(factoryWorkerDeductions, scope),
  };
}
