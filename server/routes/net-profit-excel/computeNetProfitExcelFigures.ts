import type { Request } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { HttpError } from "../../lib/httpError";
import { readNetProfitExcelFigures } from "../../services/reports/readNetProfitExcelFigures";

/** Resolve the workbook's existing authorized company selection before reading financial data. */
export function computeNetProfitExcelFigures(req: Request) {
  const isAdminOrDev = hasRolePermission(req.user?.role, "system.admin");
  const requestedCompanyId = req.query.companyId ? parseInt(req.query.companyId as string) : null;
  const companyId = isAdminOrDev && requestedCompanyId ? requestedCompanyId : req.session.currentCompanyId;
  if (!companyId) throw new HttpError(400, "No company selected");
  return readNetProfitExcelFigures({
    companyId,
    startDate: req.query.startDate ? new Date(req.query.startDate as string) : null,
    endDate: req.query.endDate ? new Date(req.query.endDate as string) : null,
    periodLabel: (req.query.periodLabel as string) || "All Time",
  });
}
