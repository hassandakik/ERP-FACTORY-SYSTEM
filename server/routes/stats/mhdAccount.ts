import type { Express } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { accountRequestBody } from "@shared/mhdAccount";
import { syncMhdProformas } from "../../services/stats/syncMhdProformas";
import { requireAuth, requireNonPOS } from "../../auth";
import { requirePageAccess } from "../../lib/permissionMiddleware";
import {
  assertCompaniesAccess,
  CompanyAccessError,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import { sendHttpError } from "../../lib/httpHandlers";
import { emptyQuery, validatedInput, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

const syncInput = { query: emptyQuery, body: accountRequestBody } satisfies RequestSchemas;

export function registerMhdAccount(app: Express) {
  app.post(
    "/api/reports/item-market-analysis/proformas/sync",
    requireAuth,
    requireNonPOS,
    requirePageAccess("page_sales_report"),
    validateRequest(syncInput),
    async (req, res) => {
      const { userId, currentCompanyId: company, currentRole: role } = req.session;
      if (!userId || !company || !role || hasRolePermission(role, "restricted.view_only")) return res.sendStatus(403);
      const data = validatedInput(req, syncInput).body;
      const scope = "mhd:v1:" + encodeURIComponent(userId) + ":" + company + ":";
      if (data.scope !== scope) return res.sendStatus(409);
      try {
        await assertCompaniesAccess(userId, [company]);
        const result = await syncMhdProformas(userId, company, data);
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(result);
      } catch (error) {
        if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
        return sendHttpError(res, error, { message: "Could not sync MHD proformas" });
      }
    }
  );
}
