// Extracted from ./costCenterReportingRoutes.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { pool } from "../../db";
import { logger } from "../../lib/logger";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { COST_CENTER_ERP_PAGE_KEY } from "../../middleware/costCenterErpPageAccess";
import { replyToPermissionContextError } from "../../lib/permissionContextReply";
import { sendHttpError } from "../../lib/httpHandlers";
import {
  type Filters,
  dateInput,
  ReportError,
  valueId,
  type Scope,
  WRITE,
  READ,
} from "../../services/cost-center-reporting/reversalPairSql";

export function parseFilters(req: Request): Filters {
  const year = new Date().getUTCFullYear();
  const month = String(new Date().getUTCMonth() + 1).padStart(2, "0");
  const from = dateInput(req.query.fromDate ?? year + "-" + month + "-01", "fromDate");
  const to = dateInput(
    req.query.toDate ?? new Date(Date.UTC(year, Number(month), 0)).toISOString().slice(0, 10),
    "toDate"
  );
  if (from > to) throw new ReportError(400, "fromDate must not be after toDate");
  const delta = Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z");
  if (delta > 1000 * 60 * 60 * 24 * 366 * 5) throw new ReportError(400, "Choose a date window of five years or less");
  const costCenterId = req.query.costCenterId === undefined ? null : valueId(req.query.costCenterId);
  const accountId = req.query.accountId === undefined ? null : valueId(req.query.accountId);
  const t = req.query.treatment ?? "ALL";
  if (t !== "ALL" && t !== "EXPENSE" && t !== "INVENTORY_COST") throw new ReportError(400, "Invalid cost treatment");
  return { from, to, costCenterId, accountId, treatment: t };
}

export async function resolveScope(
  req: Request,
  write = false,
  consolidated = false,
  erpPages = false
): Promise<Scope> {
  const c = await getActiveCompanyPermissionContext(req);
  if (!(write ? WRITE : READ).has(c.role)) throw new ReportError(403, "Cost center accounting permission required");
  if (!consolidated) return { companyIds: [c.companyId], companyId: c.companyId, userId: c.userId, role: c.role };
  if (!WRITE.has(c.role)) throw new ReportError(403, "Consolidated reports require Admin, Owner or Developer");
  const accessible = await getAccessibleCompanyIds(c.userId);
  if (hasRolePermission(c.role, "system.developer")) {
    if (accessible.size > 150)
      throw new ReportError(413, "Consolidated reporting exceeds 150 companies; narrow the authorized scope");
    return {
      companyIds: [...accessible].sort((a, b) => a - b),
      companyId: c.companyId,
      userId: c.userId,
      role: c.role,
    };
  }
  // A role in the selected company is not a license to read another company.
  // Require an authorized accounting role in each included company as well.
  const rows = await pool.query("SELECT company_id,role FROM user_company_roles WHERE user_id=$1", [c.userId]);
  // ERP Cost Centers is owned by the per-company Accounts page (same rule as
  // /api/my-erp-pages), so an Owner cannot consolidate a company where that
  // page was not assigned. Factory consolidation keeps its own boundary.
  const accountsGranted = erpPages
    ? new Set(
        (
          await pool.query("SELECT company_id FROM erp_user_page_access WHERE user_id=$1 AND page_key=$2", [
            c.userId,
            COST_CENTER_ERP_PAGE_KEY,
          ])
        ).rows.map((x: { company_id: number }) => Number(x.company_id))
      )
    : null;
  const authorized = rows.rows
    .filter(
      (x: { company_id: number; role: string }) =>
        WRITE.has(x.role) &&
        accessible.has(x.company_id) &&
        (!accountsGranted || hasRolePermission(x.role, "system.admin") || accountsGranted.has(x.company_id))
    )
    .map((x: { company_id: number }) => x.company_id)
    .sort((a: number, b: number) => a - b);
  if (authorized.length > 150) throw new ReportError(413, "Consolidated reporting exceeds 150 companies");
  return { companyIds: authorized, companyId: c.companyId, userId: c.userId, role: c.role };
}

export function fail(res: Response, e: unknown) {
  if (e instanceof ReportError) return res.status(e.status).json({ message: e.message });
  if (replyToPermissionContextError(res, e)) return;
  if (e && typeof e === "object" && String((e as { code?: string }).code) === "23514")
    return res.status(409).json({ message: "Invalid budget amount or period" });
  if (e && typeof e === "object" && String((e as { code?: string }).code) === "42P01")
    return res.status(503).json({ message: "Cost centers are not installed yet", code: "COST_CENTERS_NOT_INSTALLED" });
  logger.error("Cost center reporting request failed", { module: "cost-centers", error: e });
  return sendHttpError(res, e, { message: "Cost center report unavailable" });
}
