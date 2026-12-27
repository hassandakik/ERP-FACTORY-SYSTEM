/**
 * Phase 8: supervisor-only correction of PHYSICAL pressing confirmations.
 * A void never deletes or rewrites the original evidence; the existing
 * confirmation trigger requires an append-only VOID correction event before
 * the same transaction can set voided_at and voided_by.
 *
 * This endpoint intentionally NEVER calls stock finalization or ERP accounting.
 */
import type { Express, Request, Response } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryPressingConfirmations, factoryPressingCorrections, factoryUserProfiles } from "@shared/schema";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  validateRequest,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import {
  registerPressingConfirmationVoidRoute,
  fail,
  requireSupervisor,
} from "./registerPressingConfirmationVoidRoute";
import { validId } from "../../../services/factory/pressing-correction/pressingVoidInput";
import { restorePressingConfirmation } from "./pressingConfirmationRestore";

const listParams = z
  .object({
    confirmationId: z.coerce.number().int().positive().optional(),
    reference: z.string().trim().min(1).max(100).optional(),
    limit: z.coerce.number().int().positive().max(200).default(100),
  })
  .strict();

const restoreInput = { params: stringIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerFactoryPressingCorrectionRoutes(app: Express): void {
  registerPressingConfirmationVoidRoute(app);

  // One-click Return: restore a voided pressing result without rescanning or
  // editing historical evidence. A linked replacement keeps the original
  // operator, machine, measured KG, production date and scan timestamp.
  app.post(
    "/api/factory/pressing-machines/confirmations/:id/restore",
    requireAuth,
    validateRequest(restoreInput),
    async (req: Request, res: Response) => {
      try {
        const ctx = await requireSupervisor(req);
        const confirmationId = validId(req.params.id);
        const outcome = await db.transaction(async (tx) =>
          restorePressingConfirmation(tx, ctx, req.session, confirmationId)
        );
        return res.status(200).json(outcome);
      } catch (error) {
        return fail(res, error);
      }
    }
  );

  app.get("/api/factory/pressing-machines/corrections", requireAuth, async (req: Request, res: Response) => {
    try {
      const ctx = await requireSupervisor(req);
      const filters = listParams.parse(req.query);
      const where = [eq(factoryPressingCorrections.companyId, ctx.companyId)];
      if (filters.confirmationId) {
        where.push(eq(factoryPressingCorrections.confirmationId, filters.confirmationId));
      }
      // Reference lookups use a company-scoped subquery, not unrestricted IDs.
      if (filters.reference) {
        const ids = await db
          .select({ id: factoryPressingConfirmations.id })
          .from(factoryPressingConfirmations)
          .where(
            and(
              eq(factoryPressingConfirmations.companyId, ctx.companyId),
              eq(factoryPressingConfirmations.referenceNumber, filters.reference.toUpperCase())
            )
          )
          .limit(200);
        if (!ids.length) return res.json([]);
        // Avoid stitching user values into SQL. Company and reference are
        // parameterized; each original correction ID is server-selected.
        const values = ids.map((row) => row.id);
        where.push(inArray(factoryPressingCorrections.confirmationId, values));
      }
      const rows = await db
        .select()
        .from(factoryPressingCorrections)
        .where(and(...where))
        .orderBy(desc(factoryPressingCorrections.createdAt), desc(factoryPressingCorrections.id))
        .limit(filters.limit);
      // Supervisor identity stays as immutable user ID in the audit table,
      // but UI receives only the current company-specific display name.
      const supervisorIds = [...new Set(rows.map((row) => row.supervisorUserId))];
      const profiles = supervisorIds.length
        ? await db
            .select({
              userId: factoryUserProfiles.userId,
              displayName: factoryUserProfiles.displayName,
            })
            .from(factoryUserProfiles)
            .where(
              and(eq(factoryUserProfiles.companyId, ctx.companyId), inArray(factoryUserProfiles.userId, supervisorIds))
            )
        : [];
      const names = new Map(profiles.map((row) => [row.userId, row.displayName.trim()]));
      return res.json(
        rows.map((row) => ({
          ...row,
          supervisorDisplayName: names.get(row.supervisorUserId) || "Display name not set",
        }))
      );
    } catch (error) {
      return fail(res, error);
    }
  });
}
