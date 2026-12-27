// Extracted from ./factoryPressingCorrectionRoutes.ts (the one-click Return transaction for a voided pressing scan).
import type { Request } from "express";
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import {
  factoryBales,
  factoryPressingMachines,
  factoryPressingConfirmations,
  factoryPressingCorrections,
} from "@shared/schema";
import { logAudit } from "../../../services/helpers/auditHelpers";
import type { ActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { CorrectionError } from "../../../services/factory/pressing-correction/pressingVoidInput";

type PressingConfirmation = typeof factoryPressingConfirmations.$inferSelect;

/**
 * Locks the confirmation's machine then its bale (matching void and scan lock
 * order to prevent concurrent duplicate restores); a deleted bale cannot return.
 */
async function lockRestoreMachineAndBale(tx: DbTransaction, companyId: number, confirmationId: number) {
  const [target] = await tx
    .select({
      machineId: factoryPressingConfirmations.machineId,
      baleId: factoryPressingConfirmations.baleId,
    })
    .from(factoryPressingConfirmations)
    .where(
      and(eq(factoryPressingConfirmations.companyId, companyId), eq(factoryPressingConfirmations.id, confirmationId))
    )
    .limit(1);
  if (!target) throw new CorrectionError(404, "PRESSING_CONFIRMATION_NOT_FOUND", "Pressing confirmation not found");

  // Match void and scan lock order to prevent concurrent duplicate restores.
  const [machine] = await tx
    .select({ id: factoryPressingMachines.id })
    .from(factoryPressingMachines)
    .where(and(eq(factoryPressingMachines.companyId, companyId), eq(factoryPressingMachines.id, target.machineId)))
    .for("update");
  if (!machine) throw new CorrectionError(404, "PRESSING_MACHINE_NOT_FOUND", "Machine not found");
  const [bale] = await tx
    .select({
      id: factoryBales.id,
      deletedAt: factoryBales.deletedAt,
      status: factoryBales.status,
    })
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, target.baleId)))
    .for("update");
  if (!bale || bale.deletedAt || bale.status === "DELETED") {
    throw new CorrectionError(
      409,
      "PRESSING_BALE_DELETED",
      "A deleted factory bale cannot be returned to pressing counts"
    );
  }
}

/** Locks the voided original; refuses one that is still active or whose bale already has an active scan. */
async function lockVoidedOriginal(tx: DbTransaction, companyId: number, confirmationId: number) {
  const [original] = await tx
    .select()
    .from(factoryPressingConfirmations)
    .where(
      and(eq(factoryPressingConfirmations.companyId, companyId), eq(factoryPressingConfirmations.id, confirmationId))
    )
    .for("update");
  if (!original) throw new CorrectionError(404, "PRESSING_CONFIRMATION_NOT_FOUND", "Pressing confirmation not found");
  if (!original.voidedAt) {
    throw new CorrectionError(409, "PRESSING_NOT_VOIDED", "This pressing scan is already active");
  }
  const [active] = await tx
    .select({ id: factoryPressingConfirmations.id })
    .from(factoryPressingConfirmations)
    .where(
      and(
        eq(factoryPressingConfirmations.companyId, companyId),
        eq(factoryPressingConfirmations.baleId, original.baleId),
        isNull(factoryPressingConfirmations.voidedAt)
      )
    )
    .limit(1);
  if (active) {
    throw new CorrectionError(
      409,
      "PRESSING_ALREADY_CONFIRMED",
      "This bale already has an active pressing scan; refresh the list"
    );
  }
  return original;
}

/** A linked replacement keeping the original operator, machine, measured KG, production date and scan timestamp. */
async function insertRestoredConfirmation(tx: DbTransaction, original: PressingConfirmation) {
  const [restored] = await tx
    .insert(factoryPressingConfirmations)
    .values({
      companyId: original.companyId,
      baleId: original.baleId,
      machineId: original.machineId,
      assignmentId: original.assignmentId,
      sessionId: original.sessionId,
      shiftId: original.shiftId,
      userId: original.userId,
      userNameSnapshot: original.userNameSnapshot,
      machineNameSnapshot: original.machineNameSnapshot,
      referenceNumber: original.referenceNumber,
      articleCode: original.articleCode,
      productName: original.productName,
      weightKg: original.weightKg,
      requestId: "supervisor-restore-" + randomUUID(),
      deviceCapturedAt: original.deviceCapturedAt,
      confirmedAt: original.confirmedAt,
      confirmedAtSource: original.confirmedAtSource,
      receivedAt: original.receivedAt ?? original.confirmedAt,
      productionDate: original.productionDate,
      timezoneName: original.timezoneName,
    })
    .onConflictDoNothing()
    .returning();
  if (!restored) {
    throw new CorrectionError(
      409,
      "PRESSING_ALREADY_CONFIRMED",
      "Another pressing scan is already active for this bale"
    );
  }
  return restored;
}

/** The append-only RECONFIRM correction and its audit row. */
async function recordRestoreCorrection(
  tx: DbTransaction,
  ctx: ActiveCompanyPermissionContext,
  session: Request["session"],
  original: PressingConfirmation,
  restored: PressingConfirmation
) {
  const now = new Date();
  const [correction] = await tx
    .insert(factoryPressingCorrections)
    .values({
      companyId: ctx.companyId,
      confirmationId: original.id,
      replacementConfirmationId: restored.id,
      action: "RECONFIRM",
      reason: "Returned to active pressing scans by supervisor",
      supervisorUserId: ctx.userId,
      createdAt: now,
    })
    .returning();
  await logAudit(
    {
      userId: ctx.userId,
      username: String(session.username || ctx.userId),
      companyId: ctx.companyId,
      action: "restore",
      tableName: "factory_pressing_confirmations",
      recordId: restored.id,
      recordIdentifier: restored.referenceNumber,
      changes: {
        returnedFromId: { old: null, new: original.id },
        correctionId: { old: null, new: correction.id },
        originalScanAt: { old: null, new: original.confirmedAt.toISOString() },
      },
    },
    tx
  );
  return correction;
}

/** Restores a voided pressing result without rescanning or editing historical evidence. */
export async function restorePressingConfirmation(
  tx: DbTransaction,
  ctx: ActiveCompanyPermissionContext,
  session: Request["session"],
  confirmationId: number
) {
  await lockRestoreMachineAndBale(tx, ctx.companyId, confirmationId);
  const original = await lockVoidedOriginal(tx, ctx.companyId, confirmationId);
  const restored = await insertRestoredConfirmation(tx, original);
  const correction = await recordRestoreCorrection(tx, ctx, session, original, restored);
  return {
    confirmationId: restored.id,
    returnedFromId: original.id,
    correctionId: correction.id,
    referenceNumber: restored.referenceNumber,
    message: "Bale returned to active pressing scans",
  };
}
