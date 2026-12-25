import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { users, userCompanyRoles } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../db";
import { canAccess } from "../../lib/permissionHelpers";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import {
  getActiveCompanyPermissionContext,
  ActiveCompanyPermissionContextError,
  type ActiveCompanyPermissionContext,
} from "./activeCompanyPermissionContext";
import { chooseActiveCompanyRole } from "./activeCompanyPermissionPolicy";
import { loadUserPermissionMap } from "./userFeatureOverrideStore";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "./databaseScopeRuntimeContext";
import { canReadWholeCompanyReport, reportFinancialFieldsAllowed } from "./filterReportReadPolicy";

const STOCK_FIELDS = ["fld_cost_price", "fld_total_value", "fld_sell_price"] as const;
const SALES_FIELDS = ["fld_cost_price", "fld_profit_margin", "fld_sell_price"] as const;
const STOCK_HIDDEN = ["stock_rates", "voucher_amounts"] as const;
const SALES_HIDDEN = ["sales_profit_cost", "analytics_financials"] as const;

export async function loadErpReportHiddenFields(userId: string): Promise<string[]> {
  const [user] = await db
    .select({ hidden: users.hiddenErpCostFields })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) throw new Error("Unable to resolve report field visibility");
  return user.hidden ?? [];
}

/** These report shapes contain financial totals and derived amounts. Until a
 * separate nonfinancial shape is implemented, refuse restricted reads rather
 * than sending invented zero balances or leaking through filters/aggregates. */
export async function requireErpFinancialReportAccess(
  req: Request,
  res: Response,
  kind: "stock" | "sales",
  wholeCompany = false
): Promise<ActiveCompanyPermissionContext | null> {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const context = await getActiveCompanyPermissionContext(req);
    const pos = hasRolePermission(context.role, "pos.terminal");
    if (
      context.companyId !== req.session.currentCompanyId ||
      pos ||
      (wholeCompany && !canReadWholeCompanyReport(context.assignedLocationId, pos))
    ) {
      res
        .status(403)
        .json({ message: "This report requires authorized company-wide or location-specific financial access." });
      return null;
    }
    const fields = kind === "stock" ? STOCK_FIELDS : SALES_FIELDS;
    const hidden = hasRolePermission(context.role, "system.admin")
      ? []
      : await loadErpReportHiddenFields(context.userId);
    if (
      !reportFinancialFieldsAllowed(
        await hasCompanyFeaturePermissions(req, fields),
        hidden,
        kind === "stock" ? STOCK_HIDDEN : SALES_HIDDEN
      )
    ) {
      res.status(403).json({ message: "Financial figures in this report are restricted for your account." });
      return null;
    }
    return context;
  } catch (error) {
    if (error instanceof ActiveCompanyPermissionContextError)
      res.status(error.status).json({ message: error.message, code: error.code });
    else res.status(503).json({ message: "Report authorization is temporarily unavailable." });
    return null;
  }
}

/** All-company reports may use only company roles that independently authorize
 * the report. Membership or the current company's Admin role alone is not enough. */
export async function authorizedWholeCompanyAnalyticsIds(req: Request, financial: boolean): Promise<number[]> {
  const context = await getActiveCompanyPermissionContext(req);
  const accessible = [...(await getAccessibleCompanyIds(context.userId))];
  if (
    !accessible.includes(context.companyId) ||
    !canReadWholeCompanyReport(context.assignedLocationId, hasRolePermission(context.role, "pos.terminal"))
  )
    return [];
  return runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(context.companyId, accessible, "authorized-companies"),
    async () => {
      const roles = await db
        .select({
          companyId: userCompanyRoles.companyId,
          role: userCompanyRoles.role,
          assignedLocationId: userCompanyRoles.assignedLocationId,
        })
        .from(userCompanyRoles)
        .where(eq(userCompanyRoles.userId, context.userId));
      const hidden = await loadErpReportHiddenFields(context.userId);
      const allowed: number[] = [];
      for (const companyId of accessible) {
        const target = chooseActiveCompanyRole(companyId, roles);
        if (!target) continue;
        const assignment = roles.find((row) => row.companyId === companyId);
        if (
          !canReadWholeCompanyReport(
            assignment?.assignedLocationId ?? null,
            hasRolePermission(target.role, "pos.terminal")
          )
        )
          continue;
        const map = await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), () =>
          loadUserPermissionMap(companyId, target.role, context.userId)
        );
        if (!canAccess(target.role, "mod_analytics", map)) continue;
        const fields = hasRolePermission(target.role, "system.admin") ? [] : hidden;
        if (
          financial &&
          !reportFinancialFieldsAllowed(
            SALES_FIELDS.every((key) => canAccess(target.role, key, map)),
            fields,
            SALES_HIDDEN
          )
        )
          continue;
        allowed.push(companyId);
      }
      return allowed;
    }
  );
}
