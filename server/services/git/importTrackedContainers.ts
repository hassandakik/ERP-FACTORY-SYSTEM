import { db } from "../../db";
import { sql } from "drizzle-orm";
import {
  containerIdsByNumber,
  aliases,
  normalizeHeader,
  str,
  isTemplateNumber,
  trackingPatch,
} from "./spTrackingImportRows";
import { resultRows } from "../../lib/queryResult";
import { type ImportUndoChange, updateContainerTrackingSchema } from "@shared/schema";
import { lockTrackingImportsTx, saveImportUndoTx } from "../importUndoSnapshots";
import { SP_IMPORT_COLUMNS, applySpTrackingRow } from "../spTrackingImportRows";

interface ImportTrackedContainersInput {
  companyId: number;
  source: Record<string, unknown>[];
}

export async function importTrackedContainers({ companyId, source }: ImportTrackedContainersInput) {
  const result = await db.execute(sql`SELECT id, container_number FROM sp_containers
          WHERE company_id = ${companyId} AND status = 'open'`);
  const mapped = containerIdsByNumber(resultRows<{ id: number; container_number: string | null }>(result));
  let updated = 0,
    skipped = 0,
    notFound = 0;
  const errors: string[] = [];
  const undoChanges: ImportUndoChange[] = [];
  const importId = await db.transaction(async (importTx) => {
    await lockTrackingImportsTx(importTx, "sp-tracking");
    for (let index = 0; index < source.length; index++) {
      const normalized: Record<string, unknown> = {};
      const processObjectentriessourceindex = () => {
        for (const [header, value] of Object.entries(source[index])) {
          const field = aliases[normalizeHeader(header)];
          if (field) normalized[field] = value;
        }
      };
      processObjectentriessourceindex();
      const number = str(normalized.containerNumber).toUpperCase();
      if (isTemplateNumber(number)) {
        skipped++;
        continue;
      }
      const id = mapped.get(number);
      if (!id) {
        notFound++;
        errors.push(`Row ${index + 2}: container ${number} not found in active Supplier Partner records`);
        continue;
      }
      try {
        const patch = trackingPatch(normalized);
        if (Object.keys(patch).length === 0) {
          skipped++;
          continue;
        }
        const validated = updateContainerTrackingSchema.safeParse(patch);
        const validateValidatedSuccess = () => {
          if (!validated.success) throw new Error("Invalid tracking data");
        };
        validateValidatedSuccess();
        const fields = Object.keys(patch) as Array<keyof typeof SP_IMPORT_COLUMNS>;
        const before = await applySpTrackingRow(importTx, companyId, id, patch, fields);
        undoChanges.push({ id, containerNumber: number, prevData: before });
        updated++;
      } catch (error) {
        skipped++;
        const resolveInstanceofMessageInvalidTracking = () =>
          error instanceof Error ? error.message : "Invalid tracking data";
        errors.push(`Row ${index + 2} (${number}): ${resolveInstanceofMessageInvalidTracking()}`);
      }
    }
    return saveImportUndoTx(importTx, companyId, "sp-tracking", undoChanges);
  });
  return { updated, skipped, notFound, errors, importId };
}
