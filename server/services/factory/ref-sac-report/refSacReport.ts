import { and, eq } from "drizzle-orm";
import type { Request } from "express";
import { factorySettings, factoryUserProfiles } from "@shared/schema";
import type { RefSacReportFilters, RefSacStockReport } from "@shared/factoryRefSacReports";
import { db } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { getFactoryAccessState } from "../../../lib/factoryAccessControl";
import { getActiveCompanyPermissionContext } from "../../security/activeCompanyPermissionContext";
import { loadRefSacStockRows } from "../refSacStockReport";
import { loadRefSacSales } from "./refSacSalesReport";

export async function loadRefSacReport(req: Request, filters: RefSacReportFilters, includeSales: boolean): Promise<RefSacStockReport> {
  const context = await getActiveCompanyPermissionContext(req);
  if (context.companyId !== filters.expectedCompanyId) throw new HttpError(409,"Factory company changed. Reload the report.");
  const access = await getFactoryAccessState(req);
  if (!access?.hasFactoryAccess || access.companyId!==context.companyId) throw new HttpError(403,"Factory access is unavailable.");
  if (context.assignedLocationId && filters.locationId && context.assignedLocationId!==filters.locationId) {
    throw new HttpError(403,"This factory location is outside your assigned location.");
  }
  const scope = { ...filters, locationId: context.assignedLocationId ?? filters.locationId };
  return db.transaction(async tx => {
    const [settings] = await tx.select({ hideSellingPrice:factorySettings.hideSellingPrice })
      .from(factorySettings).where(eq(factorySettings.companyId,context.companyId)).limit(1);
    const [profile] = await tx.select({hideAllCosts:factoryUserProfiles.hideAllCosts})
      .from(factoryUserProfiles).where(and(eq(factoryUserProfiles.companyId,context.companyId),eq(factoryUserProfiles.userId,context.userId))).limit(1);
    // Explicitly enforce price visibility on the server, not just CSS. Use
    // canonical scoped hidden fields and fail closed on unavailable access.
    const hidden = ["inventory_sell_price","inventory_sell_value","hide_export_selling_price","hide_all_costs"];
    const priceVisible = filters.includeSellPrice!=="0" && !settings?.hideSellingPrice &&
      !hidden.some(key=>access.hiddenTabs.includes(key)) && !profile?.hideAllCosts && !context.posViewOnly;
    const stock = await loadRefSacStockRows(tx,context.companyId,scope,priceVisible);
    const sales = includeSales ? await loadRefSacSales(tx,context.companyId,scope,priceVisible) :
      { sales:[],salesSummary:null,salesExcludedByContainer:false };
    return { companyId:context.companyId,locationId:scope.locationId??null,priceVisible,...stock,...sales };
  },{isolationLevel:"repeatable read",accessMode:"read only"});
}
