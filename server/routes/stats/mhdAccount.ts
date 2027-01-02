import type { Express } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { accountRequest } from "@shared/mhdAccount";
import { syncMhdProformas } from "../../services/stats/syncMhdProformas";
import { requireAuth, requireNonPOS } from "../../auth";
import { requirePageAccess } from "../../lib/permissionMiddleware";
import {
  assertCompaniesAccess,
  CompanyAccessError,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import { sendHttpError } from "../../lib/httpHandlers";

export function registerMhdAccount(app: Express) {
  app.post(
    "/api/reports/item-market-analysis/proformas/sync",
    requireAuth,
    requireNonPOS,
    requirePageAccess("page_sales_report"),
    async (req, res) => {
      const { userId, currentCompanyId: company, currentRole: role } = req.session;
      if (!userId || !company || !role || hasRolePermission(role, "restricted.view_only")) return res.sendStatus(403);
      const parsed = accountRequest.safeParse(req.body);
      if (!parsed.success) return res.sendStatus(400);
      const data = parsed.data;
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
