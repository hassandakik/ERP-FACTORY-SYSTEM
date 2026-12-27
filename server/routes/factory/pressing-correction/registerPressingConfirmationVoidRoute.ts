// Extracted from ./factoryPressingCorrectionRoutes.ts
import type { Express, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { z, ZodError } from "zod";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import {
  factoryBales,
  factoryPressingMachines,
  factoryPressingConfirmations,
  factoryPressingCorrections,
} from "@shared/schema";
import {
  getActiveCompanyPermissionContext,
  type ActiveCompanyPermissionContext,
} from "../../../services/security/activeCompanyPermissionContext";
import { logAudit } from "../../../services/helpers/auditHelpers";
import { logger } from "../../../lib/logger";
import { emptyQuery, stringIdParams, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { replyToPermissionContextError } from "../../../lib/permissionContextReply";
import { sendHttpError } from "../../../lib/httpHandlers";

const SUPERVISORS = new Set(["Admin", "Owner"]);

const correctionRequest = z
  .object({
    // Legacy clients may still send a reason, but none is required.
    reason: z.string().trim().max(1000).optional(),
  })
  .strict();

// client/src/pages/factory/bale-stock-entry/PressingCorrectionReview.tsx posts {} to both routes.
const voidInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.union([z.undefined(), correctionRequest]),
} satisfies RequestSchemas;

export class CorrectionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export function fail(res: Response, error: unknown) {
  if (error instanceof CorrectionError)
    return res.status(error.status).json({ code: error.code, message: error.message });
  if (replyToPermissionContextError(res, error)) return;
  if (error instanceof ZodError)
    return res.status(400).json({
      code: "PRESSING_INVALID_CORRECTION",
      message: "Invalid pressing correction request",
      issues: error.issues,
    });
  logger.error("Factory pressing correction failed", { error });
  return sendHttpError(res, error, {
    code: "PRESSING_CORRECTION_FAILED",
    message: "Correction was not saved. Check history before trying again.",
  });
}

export async function requireSupervisor(req: Request): Promise<ActiveCompanyPermissionContext> {
  const ctx = await getActiveCompanyPermissionContext(req);
  if (!SUPERVISORS.has(ctx.role) || ctx.posViewOnly) {
    throw new CorrectionError(
      403,
      "PRESSING_SUPERVISOR_REQUIRED",
      "Only supervisors can correct pressing confirmations"
    );
  }
  return ctx;
}

export function validId(raw: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new CorrectionError(400, "INVALID_CONFIRMATION_ID", "Invalid pressing confirmation identifier");
  return id;
}

export function registerPressingConfirmationVoidRoute(app: Express) {
  app.post(
    "/api/factory/pressing-machines/confirmations/:id/void",
    requireAuth,
    validateRequest(voidInput),
    async (req: Request, res: Response) => {
      try {
        const ctx = await requireSupervisor(req);
        const confirmationId = validId(req.params.id);
        const { reason: suppliedReason } = correctionRequest.parse(req.body ?? {});
        const reason = suppliedReason || "Deleted from active pressing scans by supervisor";
        const outcome = await db.transaction(async (tx) => {
          // Read identity first; acquire locks in the same order as Phase 4:
          // machine → bale → existing confirmation. This also serializes
          // against pressing and machine-downtime operations.
          const [target] = await tx
            .select({
              id: factoryPressingConfirmations.id,
              machineId: factoryPressingConfirmations.machineId,
              baleId: factoryPressingConfirmations.baleId,
            })
            .from(factoryPressingConfirmations)
            .where(
              and(
                eq(factoryPressingConfirmations.companyId, ctx.companyId),
                eq(factoryPressingConfirmations.id, confirmationId)
              )
            )
            .limit(1);
          if (!target)
            throw new CorrectionError(404, "PRESSING_CONFIRMATION_NOT_FOUND", "Pressing confirmation not found");
          const [machine] = await tx
            .select({ id: factoryPressingMachines.id })
            .from(factoryPressingMachines)
            .where(
              and(
                eq(factoryPressingMachines.companyId, ctx.companyId),
                eq(factoryPressingMachines.id, target.machineId)
              )
            )
            .for("update");
          if (!machine) throw new CorrectionError(404, "PRESSING_MACHINE_NOT_FOUND", "Machine not found");
          const [bale] = await tx
            .select({ id: factoryBales.id })
            .from(factoryBales)
            .where(and(eq(factoryBales.companyId, ctx.companyId), eq(factoryBales.id, target.baleId)))
            .for("update");
          if (!bale) throw new CorrectionError(404, "PRESSING_BALE_NOT_FOUND", "Source bale not found");
          const [original] = await tx
            .select()
            .from(factoryPressingConfirmations)
            .where(
              and(
                eq(factoryPressingConfirmations.companyId, ctx.companyId),
                eq(factoryPressingConfirmations.id, confirmationId)
              )
            )
            .for("update");
          if (!original)
            throw new CorrectionError(404, "PRESSING_CONFIRMATION_NOT_FOUND", "Pressing confirmation not found");
          if (original.voidedAt) {
            throw new CorrectionError(
              409,
              "PRESSING_ALREADY_VOIDED",
              "This confirmation has already been voided. Its original history is preserved."
            );
          }
          const now = new Date();
          // Append immutable evidence FIRST. The database trigger rejects
          // any void update without this matching supervisor correction.
          const [correction] = await tx
            .insert(factoryPressingCorrections)
            .values({
              companyId: ctx.companyId,
              confirmationId: original.id,
              replacementConfirmationId: null,
              action: "VOID",
              reason,
              supervisorUserId: ctx.userId,
              createdAt: now,
            })
            .returning();
          const [voided] = await tx
            .update(factoryPressingConfirmations)
            .set({
              voidedAt: now,
              voidedBy: ctx.userId,
            })
            .where(
              and(
                eq(factoryPressingConfirmations.companyId, ctx.companyId),
                eq(factoryPressingConfirmations.id, original.id)
              )
            )
            .returning();
          await logAudit(
            {
              userId: ctx.userId,
              username: String(req.session.username || ctx.userId),
              companyId: ctx.companyId,
              action: "void",
              tableName: "factory_pressing_confirmations",
              recordId: original.id,
              recordIdentifier: original.referenceNumber,
              changes: {
                reason: { old: null, new: reason },
                voidedAt: { old: null, new: now.toISOString() },
                machineId: { old: original.machineId, new: original.machineId },
                correctionId: { old: null, new: correction.id },
              },
            },
            tx
          );
          return {
            correctionId: correction.id,
            confirmationId: voided.id,
            referenceNumber: voided.referenceNumber,
            voidedAt: now.toISOString(),
            voidedBy: ctx.userId,
            needsRescan: true,
            stockFinalized: false,
            message: "Pressing scan removed from active counts. The original remains in audit history.",
          };
        });
        return res.status(200).json(outcome);
      } catch (error) {
        return fail(res, error);
      }
    }
  );
}
