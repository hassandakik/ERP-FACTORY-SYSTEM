import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { factorySettings, factoryUserProfiles } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../db";
import { getFactoryAccessState } from "../../lib/factoryAccessControl";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import {
  getActiveCompanyPermissionContext,
  ActiveCompanyPermissionContextError,
} from "./activeCompanyPermissionContext";
import { canReadPriceComparison, factoryReportVisibility } from "./factoryReportFieldPolicy";

export async function requireFactoryReportReadAccess(
  req: Request,
  res: Response,
  companyId: number,
  options: { wholeCompany?: boolean; comparisonKind?: unknown } = {}
) {
  res.set("Cache-Control", "private, no-store");
  try {
    const context = await getActiveCompanyPermissionContext(req);
    const access = await getFactoryAccessState(req);
    if (context.companyId !== companyId || !access?.hasFactoryAccess || access.companyId !== companyId) {
      res.status(403).json({ message: "Factory company access is restricted." });
      return null;
    }
    const wholeCompany = context.assignedLocationId === null && !hasRolePermission(context.role, "pos.terminal");
    if (options.wholeCompany && !wholeCompany) {
      res.status(403).json({ message: "This report requires company-wide access." });
      return null;
    }
    const [[settings], [profile], costGrant, sellGrant, documentGrant] = await Promise.all([
      db
        .select({ hideSellingPrice: factorySettings.hideSellingPrice, hideAvgCost: factorySettings.hideAvgCost })
        .from(factorySettings)
        .where(eq(factorySettings.companyId, companyId))
        .limit(1),
      db
        .select({ hideAllCosts: factoryUserProfiles.hideAllCosts })
        .from(factoryUserProfiles)
        .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, context.userId)))
        .limit(1),
      hasCompanyFeaturePermissions(req, ["fld_cost_price", "fld_total_value"]),
      hasCompanyFeaturePermissions(req, ["fld_sell_price"]),
      hasCompanyFeaturePermissions(req, ["fld_proforma_price"]),
    ]);
    const visibility = factoryReportVisibility({
      hidden: access.hiddenTabs,
      hideAllCosts: !!profile?.hideAllCosts,
      hideAvgCost: !!settings?.hideAvgCost,
      hideSellingPrice: !!settings?.hideSellingPrice,
      posViewOnly: context.posViewOnly,
      costGrant,
      sellGrant,
      documentGrant,
    });
    if (
      req.query.profile === "price-comparison" &&
      !canReadPriceComparison({
        fullAccess: access.fullAccess,
        wholeCompany,
        visibility,
        hidden: access.hiddenTabs,
        kind: options.comparisonKind,
      })
    ) {
      res.status(403).json({ message: "Document price comparison is restricted for your account." });
      return null;
    }
    return { context, access, visibility };
  } catch (error) {
    if (error instanceof ActiveCompanyPermissionContextError)
      res.status(error.status).json({ message: error.message, code: error.code });
    else res.status(503).json({ message: "Factory report authorization is temporarily unavailable." });
    return null;
  }
}
