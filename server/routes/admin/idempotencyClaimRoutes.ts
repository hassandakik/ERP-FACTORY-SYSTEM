import type { Express, Request, Response } from "express";
import { z } from "zod";

import { requireAuth, requireRole } from "../../auth";
import { emptyBody, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { listIdempotencyClaims, reapStaleIdempotencyClaims } from "../../services/accounting/idempotencyClaimReaper";

const staleAfterMinutes = z.coerce.number().int().min(1).max(10_080).optional();

const listInput = {
  query: z.strictObject({ staleAfterMinutes: z.string().regex(/^\d+$/).optional() }),
} satisfies RequestSchemas;

const reapInput = {
  query: z.strictObject({}),
  body: z.union([emptyBody, z.strictObject({ staleAfterMinutes })]),
} satisfies RequestSchemas;

function sessionCompany(req: Request, res: Response): number | null {
  const companyId = req.session.currentCompanyId;
  if (!companyId) {
    res.status(400).json({ code: "COMPANY_REQUIRED", message: "No company selected" });
    return null;
  }
  return companyId;
}

/**
 * Stuck idempotency claims of the active company (audit S-03). The listing is
 * read-only; the reap action resolves this company's claims left `processing`
 * past the threshold as abandoned (never deletes them), exactly as the
 * scheduled sweep does for every company. Admin and Owner only; the company
 * always comes from the session.
 */
export function registerIdempotencyClaimRoutes(app: Express): void {
  app.get(
    "/api/admin/idempotency-claims",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(listInput),
    async (req: Request, res: Response) => {
      const companyId = sessionCompany(req, res);
      if (!companyId) return;
      const { query } = validatedInput(req, listInput);
      res.setHeader("Cache-Control", "private, no-store");
      res.json(
        await listIdempotencyClaims(companyId, { staleAfterMinutes: Number(query.staleAfterMinutes) || undefined })
      );
    }
  );

  app.post(
    "/api/admin/idempotency-claims/reap",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(reapInput),
    async (req: Request, res: Response) => {
      const companyId = sessionCompany(req, res);
      if (!companyId) return;
      const { body } = validatedInput(req, reapInput);
      const result = await reapStaleIdempotencyClaims({ companyId, staleAfterMinutes: body?.staleAfterMinutes });
      res.json(result);
    }
  );
}
