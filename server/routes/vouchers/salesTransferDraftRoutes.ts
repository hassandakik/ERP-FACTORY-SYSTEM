import { tracking } from "../../services/sales-transfer/tracking";
import { correctOrder, correctionInput } from "../../services/sales-transfer/correctOrder";
import { chargeInput } from "@shared/salesTransferCharges";
import { z } from "zod";
import { confirmSalesTransfer } from "../../services/sales-transfer/confirmOrder";
import type { Express, Request, Response } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { requireAuth, requireNonPOS } from "../../auth";
import { pool } from "../../db";
import { hasCompanyFeaturePermissions, requireActionAccess } from "../../lib/permissionMiddleware";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { loadErpReportHiddenFields } from "../../services/security/filterReportReadAccess";
import { reportFinancialFieldsAllowed } from "../../services/security/filterReportReadPolicy";
import { draftCatalog, DraftError, type DraftScope } from "../../services/sales-transfer/draftCatalog";
import { draftInput, saveDraft } from "../../services/sales-transfer/saveDraft";

async function scopeFor(req: Request): Promise<DraftScope | null> {
  const ctx = await getActiveCompanyPermissionContext(req);
  if (
    ctx.companyId !== req.session.currentCompanyId ||
    hasRolePermission(ctx.role, "pos.terminal") ||
    hasRolePermission(ctx.role, "restricted.view_only") ||
    hasRolePermission(ctx.role, "restricted.create_only")
  )
    return null;
  const hidden = hasRolePermission(ctx.role, "system.admin") ? [] : await loadErpReportHiddenFields(ctx.userId);
  return {
    userId: ctx.userId,
    source: ctx.companyId,
    locationId: ctx.assignedLocationId,
    companies: [...(await getAccessibleCompanyIds(ctx.userId))],
    canReview: hasRolePermission(ctx.role, "company.owner") || hasRolePermission(ctx.role, "company.admin"),
    privileged: hasRolePermission(ctx.role, "company.privileged"),
    canExport: await hasCompanyFeaturePermissions(req, ["exp_excel", "exp_stock_report"]),
    costs: reportFinancialFieldsAllowed(
      await hasCompanyFeaturePermissions(req, ["fld_cost_price", "fld_total_value"]),
      hidden,
      ["stock_rates", "voucher_amounts"],
    ),
  };
}

const confirmation = {
  body: z.strictObject({
    source: z.number().int().positive(),
    orderId: z.uuid(),
    expectedVersion: z.number().int().positive(),
    requestKey: z.uuid(),
    charges: chargeInput.optional(),
    supplier: z.number().int().positive().max(2147483647),
  }),
};

async function handleDraft(req: Request, res: Response, confirm: boolean | "correct" = false) {
  res.setHeader("Cache-Control", "private, no-store");
  const scope = await scopeFor(req);
  if (!scope) return res.status(403).json({ message: "Sales transfer access is required." });
  if (
    !confirm &&
    req.method !== "GET" &&
    (req.method === "POST") !== (validatedInput(req, draftInput).body.version === 0)
  )
    return res.status(409).json({ message: "Use the current draft version." });
  const client = await pool.connect();
  try {
    if (confirm === "correct") {
      if (!scope.canReview || !scope.costs || scope.locationId !== null)
        return res.status(403).json({ message: "Transfer review access required." });
      return res.json(await correctOrder(client, scope, validatedInput(req, correctionInput).body));
    }
    if (confirm) {
      const { source, supplier, ...input } = validatedInput(req, confirmation).body;
      if (!scope.costs || !scope.canReview || scope.source !== source)
        return res.status(403).json({ message: "Review access required." });
      const receipt = await confirmSalesTransfer(
        client,
        scope,
        { ...input, reason: "Confirm transfer to Properties supplier " + supplier },
        supplier,
      );
      return res.json(receipt);
    }
    await client.query("BEGIN");
    if (req.method === "GET" && req.query.history === "1") {
      const filter = z
        .object({
          search: z.string().trim().max(100).default(""),
          page: z.coerce.number().int().min(0).max(100000).default(0),
        })
        .safeParse(req.query);
      if (!filter.success) throw new DraftError("Invalid transfer history filters.");
      const history = await tracking(client, scope, filter.data.search, filter.data.page);
      await client.query("COMMIT");
      return res.json(history);
    }
    const result =
      req.method === "GET"
        ? await draftCatalog(client, scope)
        : await saveDraft(client, scope, validatedInput(req, draftInput).body);
    await client.query("COMMIT");
    return res.json(result);
  } catch (error) {
    await client.query("ROLLBACK");
    if (error instanceof DraftError) return res.status(409).json({ message: error.message });
    if (
      error instanceof Error &&
      (/^Stale sales transfer|^Conflicting sales transfer|^Invalid sales transfer transition|^Sales transfer route/.test(
        error.message,
      ) ||
        ("code" in error && ["23505", "40001", "40P01"].includes(String(error.code))))
    ) {
      return res.status(409).json({ message: "This order changed. Refresh and reopen its latest draft." });
    }
    throw error;
  } finally {
    client.release();
  }
}

export function registerSalesTransferDraftRoutes(app: Express) {
  app.post(
    "/api/stock-transfers/sales-drafts/confirm",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(confirmation),
    async (req, res) => handleDraft(req, res, true),
  );
  app.post(
    "/api/stock-transfers/sales-drafts/correct",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(correctionInput),
    async (req, res) => handleDraft(req, res, "correct"),
  );
  app.get(
    "/api/stock-transfers/sales-drafts",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    async (req, res) => handleDraft(req, res),
  );
  app.post(
    "/api/stock-transfers/sales-drafts",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(draftInput),
    async (req, res) => handleDraft(req, res),
  );
  app.patch(
    "/api/stock-transfers/sales-drafts",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(draftInput),
    async (req, res) => handleDraft(req, res),
  );
}
