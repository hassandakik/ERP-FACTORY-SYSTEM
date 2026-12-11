import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../db";
import { factoryUserProfiles, users } from "@shared/schema";
import { eq } from "drizzle-orm";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";

export interface ExportPriceVisibility {
  hideSelling: boolean;
  hideCost: boolean;
  hideProformaPrice: boolean;
}

export async function getExportPriceVisibility(req: import("express").Request): Promise<ExportPriceVisibility> {
  try {
    const userId = req.user?.id ? String(req.user.id) : null;
    if (!userId) return { hideSelling: true, hideCost: true, hideProformaPrice: true };

    const role: string = req.user?.role || "";
    // Developer and Admin can always see everything in exports
    if (hasRolePermission(role, "system.admin")) {
      return { hideSelling: false, hideCost: false, hideProformaPrice: false };
    }

    // All other roles (Owner, Manager, POS, Normal User): check their factoryUserProfiles.hiddenCostFields
    const [profile] = await db
      .select({ hiddenCostFields: factoryUserProfiles.hiddenCostFields })
      .from(factoryUserProfiles)
      .where(eq(factoryUserProfiles.userId, userId))
      .limit(1);

    const fields: string[] = profile?.hiddenCostFields ?? [];
    return {
      hideSelling: fields.includes("hide_export_selling_price"),
      hideCost: fields.includes("hide_export_cost_price"),
      hideProformaPrice: fields.includes("hide_proforma_price") || fields.includes("hide_export_selling_price"),
    };
  } catch {
    return { hideSelling: false, hideCost: false, hideProformaPrice: false };
  }
}

export interface ErpExportVisibility {
  hideSelling: boolean;
  hideCost: boolean;
  hideSalesProfitCost: boolean;
}

async function loadErpExportFields(req: import("express").Request): Promise<string[]> {
  const { id, role } = req.user ?? {};
  if (!id || !role) throw new Error("ERP export visibility requires an authenticated role");
  if (hasRolePermission(role, "system.admin")) return [];

  const [user] = await db
    .select({ hiddenErpCostFields: users.hiddenErpCostFields })
    .from(users)
    .where(eq(users.id, String(id)))
    .limit(1);
  if (!user) throw new Error("Could not load ERP export visibility");
  return user.hiddenErpCostFields ?? [];
}

/** Resolve current ERP export and page-cost restrictions before writing a workbook. */
export async function canExportErpCosts(req: import("express").Request, ...pageFields: string[]): Promise<boolean> {
  return !areErpExportCostsHidden(await loadErpExportFields(req), ...pageFields);
}

/**
 * ERP/POS context export visibility — reads from users.hiddenErpCostFields.
 * Developer and Admin always see everything.
 * Everyone else respects their individual field restriction settings.
 */
export async function getErpExportVisibility(req: import("express").Request): Promise<ErpExportVisibility> {
  try {
    const fields = await loadErpExportFields(req);
    return {
      hideSelling: fields.includes("hide_export_selling_price"),
      hideCost: areErpExportCostsHidden(fields),
      hideSalesProfitCost: fields.includes("sales_profit_cost"),
    };
  } catch {
    return { hideSelling: false, hideCost: false, hideSalesProfitCost: false };
  }
}
