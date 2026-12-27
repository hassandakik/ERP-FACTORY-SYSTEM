import { logAudit } from "../../helpers/auditHelpers";
import type { DbTransaction } from "../../../db";
import { factoryMixBatches } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { MixEditRequestError } from "../mixBatchEditRequest";

export class CompletedMixBatchSourceEditError extends Error {
  readonly code = "MIX_BATCH_COMPLETED_SOURCE_EDIT_REQUIRES_REVIEW";
  constructor() {
    super(
      "Completed mix batches cannot have source materials repriced automatically. Use the reviewed correction workflow."
    );
  }
}

export function validateMixText(name: unknown, notes: unknown) {
  if (
    (name !== undefined && name !== null && typeof name !== "string") ||
    (notes !== undefined && notes !== null && typeof notes !== "string")
  ) {
    throw new MixEditRequestError("Name and notes must be text.");
  }
  if (typeof name === "string" && name.length > 500) {
    throw new MixEditRequestError("Batch name is too long.");
  }
}

export function validateMixDate(batchDate: unknown) {
  if (batchDate !== undefined && batchDate !== null && batchDate !== "") {
    const iso = String(batchDate);
    if (
      typeof batchDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(iso) ||
      Number.isNaN(Date.parse(iso)) ||
      new Date(iso).toISOString().slice(0, 10) !== iso
    ) {
      throw new MixEditRequestError("Batch date must be a valid YYYY-MM-DD date.", "MIX_EDIT_INVALID_DATE");
    }
  }
}

export function mixMetadataPatch(
  name: string | null | undefined,
  notes: string | null | undefined,
  batchDate: string | null | undefined
) {
  const updates: Partial<typeof factoryMixBatches.$inferInsert> = {};
  if (name !== undefined) updates.name = name?.trim() || null;
  if (notes !== undefined) updates.notes = notes?.trim() || null;
  if (batchDate !== undefined) updates.batchDate = batchDate || null;
  return updates;
}

export async function updateMixMetadataTx(
  tx: DbTransaction,
  batch: typeof factoryMixBatches.$inferSelect,
  updates: ReturnType<typeof mixMetadataPatch>,
  actor: { userId: string; username: string }
) {
  const { id, companyId } = batch;
  const { name, notes, batchDate } = updates;
  const [written] = await tx
    .update(factoryMixBatches)
    .set(updates)
    .where(
      and(eq(factoryMixBatches.id, id), eq(factoryMixBatches.companyId, companyId), isNull(factoryMixBatches.deletedAt))
    )
    .returning();
  if (!written) throw new Error("Mix batch is no longer available");
  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId,
      action: "update",
      tableName: "factory_mix_batches",
      recordId: id,
      recordIdentifier: batch.batchCode + (written.name ? ` – ${written.name}` : ""),
      changes: {
        ...(name !== undefined ? { name: { old: batch.name ?? null, new: written.name ?? null } } : {}),
        ...(notes !== undefined ? { notes: { old: batch.notes ?? null, new: written.notes ?? null } } : {}),
        ...(batchDate !== undefined
          ? { batchDate: { old: batch.batchDate ?? null, new: written.batchDate ?? null } }
          : {}),
      },
    },
    tx
  );
  return written;
}
