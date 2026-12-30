// Extracted from ./factoryPressingConfirmationRoutes.ts to keep that module under the source-size cap.
import { isRoleIn, READ_ONLY_ROLES } from "@shared/roleGroups";
import type { Express, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { factoryPressingConfirmations } from "@shared/schema";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";

import {
  ConfirmationError,
  confirmSchema,
  normalizeReference,
  receipt,
  sendFailure,
  type ConfirmInput,
} from "./factoryPressingConfirmationRoutesReceipt";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

import { confirmPressingProduction } from "../../services/factory/confirmPressingProduction";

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
        if (ctx.posViewOnly || isRoleIn(READ_ONLY_ROLES, ctx.role)) {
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

        const result = await confirmPressingProduction({ companyId, userId, parsed, reference });
        return res.status(result.replayed ? 200 : 201).json(receipt(result.row, result.replayed));
      } catch (error) {
        sendFailure(res, error);
      }
    }
  );
}
