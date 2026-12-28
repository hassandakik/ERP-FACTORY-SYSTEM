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

async function inventoryAccess(companyId: number, role: string | undefined, userId: string) {
  if (!role || hasRolePermission(role, "pos.terminal")) return false;
  if (hasRolePermission(role, "system.admin")) return true;
  const permissions = await loadUserPermissionMap(companyId, role, userId);
  return canAccess(role, "mod_inventory", permissions) && canAccess(role, "page_location_inventory", permissions);
}

async function stockScope(req: Request, target: number): Promise<{ allowed?: number[] } | null> {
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
  if (hasRolePermission(targetRole, "company.privileged") || hasRolePermission(targetRole, "company.manager"))
    return {};
  const allowed = await resolveStockInSalesLocationIds({
    userId,
    companyId: target,
    role: targetRole,
    requestedLocationIds: [],
    currentLocationId: assignment?.assignedLocationId,
  });
  return { allowed };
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
        return res.json(await readCompanyStock(target, after, scope.allowed));
      }
    );
  } catch (error) {
    if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
    if (error instanceof StockInSalesLocationAccessError) return res.status(403).json(apiError("ROLE_FORBIDDEN"));
    throw error;
  }
}
