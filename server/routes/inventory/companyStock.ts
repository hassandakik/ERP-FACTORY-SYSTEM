import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import type { Request, Response } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { apiError } from "@shared/i18n/serverMessages";
import { canAccess } from "../../lib/permissionHelpers";
import {
  assertCompaniesAccess,
  CompanyAccessError,
  getCompanyAccessContext,
  parsePositiveCompanyId,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import { storage } from "../../storage";
import { loadUserPermissionMap } from "../../services/security/userFeatureOverrideStore";
import {
  resolveStockInSalesLocationIds,
  StockInSalesLocationAccessError,
} from "../../services/reports/stockInSalesLocationAccess";
import { selectItemMarketCompanies } from "../../services/stats/itemMarketAnalysisCompanySections";
import { readCompanyStock } from "../../services/inventory/readCompanyStock";
import { loadErpReportHiddenFields } from "../../services/security/filterReportReadAccess";
import { reportFinancialFieldsAllowed } from "../../services/security/filterReportReadPolicy";

async function inventoryAccess(companyId: number, role: string | undefined, userId: string) {
  if (!role || hasRolePermission(role, "pos.terminal")) return false;
  if (hasRolePermission(role, "system.admin")) return true;
  const permissions = await loadUserPermissionMap(companyId, role, userId);
  return canAccess(role, "mod_inventory", permissions) && canAccess(role, "page_location_inventory", permissions);
}

async function canReadStockCosts(companyId: number, role: string | undefined, userId: string): Promise<boolean> {
  if (!role || hasRolePermission(role, "pos.terminal")) return false;
  if (hasRolePermission(role, "system.admin")) return true;
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
    const [permissions, hidden] = await Promise.all([
      loadUserPermissionMap(companyId, role, userId),
      loadErpReportHiddenFields(userId),
    ]);
    return reportFinancialFieldsAllowed(
      ["fld_cost_price", "fld_total_value"].every((field) => canAccess(role, field, permissions)),
      hidden,
      ["stock_rates", "voucher_amounts", "hide_export_cost_price"],
    );
  });
}

async function stockScope(req: Request, target: number): Promise<{ allowed?: number[]; canViewCosts: boolean } | null> {
  const { userId, activeCompanyId, role } = getCompanyAccessContext(req);
  const ids = [...new Set([activeCompanyId, target])];

  const selection = await selectItemMarketCompanies(ids);
  if ("status" in selection || !(await inventoryAccess(activeCompanyId, role, userId))) return null;
  const assignment = await storage.getUserCompanyRole(userId, target);
  const targetRole =
    target === activeCompanyId
      ? role
      : (assignment?.role ?? (hasRolePermission(role, "system.developer") ? role : undefined));
  if (!targetRole || !(await inventoryAccess(target, targetRole, userId))) return null;
  // A role in one company cannot authorize costs in another. Keep quantities available
  // if either financial grant is absent or cannot be resolved.
  const canViewCosts = await (async () => {
    try {
      return (
        (await canReadStockCosts(activeCompanyId, role, userId)) &&
        (await canReadStockCosts(target, targetRole, userId))
      );
    } catch {
      return false;
    }
  })();
  if (hasRolePermission(targetRole, "company.privileged") || hasRolePermission(targetRole, "company.manager"))
    return { canViewCosts };
  const allowed = await resolveStockInSalesLocationIds({
    userId,
    companyId: target,
    role: targetRole,
    requestedLocationIds: [],
    currentLocationId: assignment?.assignedLocationId,
  });
  return { allowed, canViewCosts };
}

export async function sendCompanyStock(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const target = parsePositiveCompanyId(req.query.targetCompanyId);
    const after = req.query.after === undefined ? 0 : parsePositiveCompanyId(req.query.after);
    const { userId, activeCompanyId } = getCompanyAccessContext(req);
    const ids = [...new Set([activeCompanyId, target])];
    await assertCompaniesAccess(userId, ids);
    return await runWithDatabaseScopeRuntimeContext(
      createTenantDatabaseScope(activeCompanyId, ids, "authorized-companies"),
      async () => {
        const scope = await stockScope(req, target);
        if (!scope) return res.status(403).json(apiError("ROLE_FORBIDDEN"));
        const result = await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(target), () =>
          readCompanyStock(target, after, scope.allowed, scope.canViewCosts),
        );
        return res.json(result);
      },
    );
  } catch (error) {
    if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
    if (error instanceof StockInSalesLocationAccessError) return res.status(403).json(apiError("ROLE_FORBIDDEN"));
    throw error;
  }
}
