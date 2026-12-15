import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { loadErpReportHiddenFields } from "../../services/security/filterReportReadAccess";
import { reportFinancialFieldsAllowed } from "../../services/security/filterReportReadPolicy";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { pool } from "../../db";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { DraftError } from "../../services/sales-transfer/draftCatalog";
import { resale } from "../../services/sales-transfer/resale";

const approval = {
  body: z.strictObject({
    orderId: z.uuid(),
    requestKey: z.uuid(),
    version: z.number().int().positive(),
    companyId: z.number().int().positive(),
    review: z.string().regex(/^[a-f0-9]{64}$/),
  }),
};

async function handle(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  const ctx = await getActiveCompanyPermissionContext(req);
  if (
    ctx.companyId !== req.session.currentCompanyId ||
    !["Owner", "Admin"].includes(ctx.role) ||
    ctx.assignedLocationId !== null
  )
    return res.status(403).json({ message: "Properties owner or admin access required." });
  if (
    !reportFinancialFieldsAllowed(
      await hasCompanyFeaturePermissions(req, ["fld_cost_price", "fld_total_value"]),
      await loadErpReportHiddenFields(ctx.userId),
      ["stock_rates", "voucher_amounts"],
    )
  )
    return res.status(403).json({ message: "Cost access required." });
  const companies = [...(await getAccessibleCompanyIds(ctx.userId))];
  const db = await pool.connect();
  try {
    const result = await resale(
      db,
      { companyId: ctx.companyId, userId: ctx.userId, companies },
      req.method === "POST" ? validatedInput(req, approval).body : undefined,
    );
    return res.json(result);
  } catch (e) {
    if (e instanceof DraftError) return res.status(409).json({ message: e.message });
    if (
      e instanceof Error &&
      (/^(Stale|Conflicting) sales transfer/.test(e.message) ||
        ("code" in e && ["40001", "40P01", "23505"].includes(String(e.code))))
    )
      return res.status(409).json({ message: "The order changed. Refresh the resale queue." });
    throw e;
  } finally {
    db.release();
  }
}

export function registerResaleRoutes(app: Express) {
  app.get("/api/intercompany-container-trading/resales", requireAuth, requireRole("Owner", "Admin"), async (req, res) =>
    handle(req, res),
  );
  app.post(
    "/api/intercompany-container-trading/resales",
    requireAuth,
    requireRole("Owner", "Admin"),
    validateRequest(approval),
    async (req, res) => handle(req, res),
  );
}
