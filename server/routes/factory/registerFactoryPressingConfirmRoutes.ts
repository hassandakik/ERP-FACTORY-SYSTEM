// Extracted from ./factoryPressingConfirmationRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { factoryPressingConfirmations } from "@shared/schema";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { logAudit } from "../helpers/auditHelpers";
import { capturePhase9PressingTx } from "../../edge/phase9PressingOutbox";
import {
  ConfirmationError,
  confirmSchema,
  normalizeReference,
  receipt,
  sendFailure,
  type ConfirmInput,
} from "./factoryPressingConfirmationRoutesReceipt";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { handlePostFactoryPressingMachinesConfirmStep1 } from "./handlePostFactoryPressingMachinesConfirmStep1";
import { handlePostFactoryPressingMachinesConfirmStep2 } from "./handlePostFactoryPressingMachinesConfirmStep2";

// client/src/pages/factory/pressing-scanner/pressingConfirmClient.ts posts the queued row payload.
const confirmInput = { query: emptyQuery, body: confirmSchema } satisfies RequestSchemas;

export function registerFactoryPressingConfirmRoutes(app: Express): void {
  app.post(
    "/api/factory/pressing-machines/confirm",
    requireAuth,
    validateRequest(confirmInput),
    async (req: Request, res: Response) => {
      let parsed: ConfirmInput;
      try {
        parsed = confirmSchema.parse(req.body);
        const ctx = await getActiveCompanyPermissionContext(req);
        if (ctx.posViewOnly || ["View Only", "Create Only", "ERP Tester"].includes(ctx.role)) {
          throw new ConfirmationError(403, "PRESSING_WRITE_DENIED", "Your role cannot confirm pressing");
        }
        const reference = normalizeReference(parsed.barcode);
        const companyId = ctx.companyId;
        const userId = ctx.userId;
        const existingRequest = await db
          .select()
          .from(factoryPressingConfirmations)
          .where(
            and(
              eq(factoryPressingConfirmations.companyId, companyId),
              eq(factoryPressingConfirmations.requestId, parsed.requestId)
            )
          )
          .limit(1);
        if (existingRequest.length) {
          const prior = existingRequest[0];
          if (
            prior.referenceNumber !== reference ||
            prior.userId !== userId ||
            prior.machineId !== parsed.machineId ||
            prior.assignmentId !== parsed.assignmentId
          ) {
            throw new ConfirmationError(
              409,
              "PRESSING_REQUEST_ID_REUSED",
              "Request ID was already used for another scan"
            );
          }
          if (prior.voidedAt)
            throw new ConfirmationError(
              409,
              "PRESSING_CONFIRMATION_VOIDED",
              "That prior scan was voided; a new confirmation request is required"
            );
          return res.json(receipt(prior, true));
        }

        const result = await db.transaction(async (tx) => {
          const step1Result = await handlePostFactoryPressingMachinesConfirmStep1(
            tx,
            companyId,
            userId,
            parsed,
            reference
          );
          if (step1Result.done) return step1Result.value;
          const { machine, assignment, operator, bale } = step1Result;

          // Physical pressing is independent of inventory lifecycle. Every
          // active, non-deleted factory item is eligible for its first pressing
          // confirmation, including stocked, reserved, sold, dispatched and
          // configured non-bale Priority products.
          // The company/bale checks and lifetime duplicate guard above still apply.

          const step2Result = await handlePostFactoryPressingMachinesConfirmStep2(
            { machine, assignment, bale, operator },
            parsed,
            tx,
            companyId,
            userId,
            reference
          );
          if (step2Result.done) return step2Result.value;
          const { created } = step2Result;
          await logAudit(
            {
              userId,
              username: operator.username,
              companyId,
              action: "create",
              tableName: "factory_pressing_confirmations",
              recordId: created.id,
              recordIdentifier: created.referenceNumber,
              changes: {
                machineId: { old: null, new: created.machineId },
                assignmentId: { old: null, new: created.assignmentId },
                pressedAt: { old: null, new: created.confirmedAt.toISOString() },
              },
            },
            tx
          );
          // Phase 9: record a distinct, immutable physical-scan event inside
          // the SAME transaction as the confirmation and its audit. Failure
          // rolls the scan back; outside LAN-primary this is a no-op.
          await capturePhase9PressingTx(tx, {
            companyId,
            actorUserId: userId,
            localConfirmationId: created.id,
            requestId: created.requestId,
            baleId: created.baleId,
            machineId: created.machineId,
            assignmentId: created.assignmentId,
            referenceNumber: created.referenceNumber,
            confirmedAt: created.confirmedAt.toISOString(),
            deviceCapturedAt: created.deviceCapturedAt?.toISOString() ?? null,
            productionDate: created.productionDate,
            timezoneName: created.timezoneName,
          });
          return { row: created, replayed: false };
        });
        return res.status(result.replayed ? 200 : 201).json(receipt(result.row, result.replayed));
      } catch (error) {
        sendFailure(res, error);
      }
    }
  );
}
