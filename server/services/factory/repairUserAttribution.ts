import { db } from "../../db";
import type { RepairCandidate } from "./attributionRepairInspection";
import { factoryDaybookEntries, factoryBalePhotos } from "@shared/schema";
import { and, eq } from "drizzle-orm";

interface RepairUserAttributionInput {
  inspection: { candidates: RepairCandidate[] };
  companyId: number;
}

export function repairUserAttribution({ inspection, companyId }: RepairUserAttributionInput) {
  return db.transaction(async (tx) => {
    const applied: RepairCandidate[] = [];
    for (const candidate of inspection.candidates) {
      if (candidate.table === "factory_daybook_entries") {
        const rows = await tx
          .update(factoryDaybookEntries)
          .set({ createdBy: candidate.userId })
          .where(
            and(
              eq(factoryDaybookEntries.id, candidate.rowId),
              eq(factoryDaybookEntries.companyId, companyId),
              eq(factoryDaybookEntries.createdBy, candidate.storedValue)
            )
          )
          .returning({ id: factoryDaybookEntries.id });
        if (rows.length !== 1) {
          throw new Error(`Daybook attribution row ${candidate.rowId} changed during repair`);
        }
      } else {
        const rows = await tx
          .update(factoryBalePhotos)
          .set({ uploadedBy: candidate.userId })
          .where(
            and(
              eq(factoryBalePhotos.id, candidate.rowId),
              eq(factoryBalePhotos.companyId, companyId),
              eq(factoryBalePhotos.uploadedBy, candidate.storedValue)
            )
          )
          .returning({ id: factoryBalePhotos.id });
        if (rows.length !== 1) {
          throw new Error(`Bale photo attribution row ${candidate.rowId} changed during repair`);
        }
      }
      applied.push(candidate);
    }
    return applied;
  });
}
