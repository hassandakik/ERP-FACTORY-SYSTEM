// Extracted from ./registerItemMarketAnalysisRoutes.ts (per-company sections and totals of the item market analysis).
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request } from "express";
import type { z } from "zod";
import { canAccess } from "../../lib/permissionHelpers";
import { loadUserPermissionMap } from "../../services/security/userFeatureOverrideStore";
import { CompanyAccessError } from "../../security/companyAccessBoundary";
import { getItemMarketAnalysis } from "../../services/reports/itemMarketAnalysisService";
import { resolveStockInSalesLocationIds } from "../../services/reports/stockInSalesLocationAccess";
import { storage } from "../../storage";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import type { querySchema } from "./itemMarketAnalysisRoutesParseStockGroupNames";
import {
  type ItemMarketCompany,
  type ItemMarketSection,
  listItemMarketStockGroups,
} from "../../services/stats/itemMarketAnalysisCompanySections";

/** Request-level inputs shared by every company section of one analysis. */
export type ItemMarketAnalysisContext = {
  activeCompanyId: number;
  userId: string;
  activeRole: string;
  session: Request["session"];
  filters: z.infer<typeof querySchema>;
  companyIds: number[];
  stockGroupNames: string[] | undefined;
};

/**
 * The requester's role in a compared company, refusing POS-only or missing
 * memberships and roles without Sales Report access there.
 */
async function resolveCompanyReportRole(context: ItemMarketAnalysisContext, company: ItemMarketCompany) {
  const { activeCompanyId, userId, activeRole } = context;
  const assignment = company.id === activeCompanyId ? undefined : await storage.getUserCompanyRole(userId, company.id);
  const role =
    company.id === activeCompanyId
      ? activeRole
      : (assignment?.role ?? (hasRolePermission(activeRole, "system.developer") ? "Developer" : null));

  if (!role || hasRolePermission(role, "pos.terminal")) {
    throw new CompanyAccessError(
      403,
      `You do not have report access to ${company.name}`,
      "COMPANY_REPORT_ACCESS_DENIED"
    );
  }

  let otw = hasRolePermission(role, "system.admin");
  if (!otw) {
    const permissionMap = await loadUserPermissionMap(company.id, role, userId);
    otw =
      context.filters.projection === "mhd" &&
      (hasRolePermission(role, "company.manager") || hasRolePermission(role, "company.owner")) &&
      canAccess(role, "page_stock_otw", permissionMap);
    if (!canAccess(role, "page_sales_report", permissionMap)) {
      throw new CompanyAccessError(
        403,
        `You do not have Sales Report access in ${company.name}`,
        "COMPANY_REPORT_ACCESS_DENIED"
      );
    }
    if (context.filters.projection === "mhd" && !canAccess(role, "page_location_inventory", permissionMap)) {
      throw new CompanyAccessError(
        403,
        "Location Inventory access required in " + company.name,
        "COMPANY_REPORT_ACCESS_DENIED"
      );
    }
  }
  return { role, assignment, otw };
}

export async function reportLocations(
  context: ItemMarketAnalysisContext,
  company: ItemMarketCompany,
  otwCompanies?: Set<number>
) {
  const { activeCompanyId, userId, session } = context;
  const { role, assignment, otw } = await resolveCompanyReportRole(context, company);
  if (otw) otwCompanies?.add(company.id);

  return resolveStockInSalesLocationIds({
    companyId: company.id,
    userId,
    role,
    currentLocationId:
      company.id === activeCompanyId ? session.currentLocationId : (assignment?.assignedLocationId ?? null),
    requestedLocationIds: [],
  });
}
async function analyzeItemMarketCompany(
  context: ItemMarketAnalysisContext,
  company: ItemMarketCompany
): Promise<ItemMarketSection> {
  const { filters, companyIds, stockGroupNames } = context;
  const locationIds = await reportLocations(context, company);
  const analysis = await getItemMarketAnalysis({
    companyId: company.id,
    locationIds,
    startDate: filters.startDate,
    endDate: filters.endDate,
    search: filters.search || undefined,
    stockGroupId: companyIds.length === 1 ? filters.stockGroupId : undefined,
    stockGroupNames,
  });

  return { company, analysis };
}

/** Every company section and the comparable stock group names, read inside the authorized-companies scope. */
export async function analyzeItemMarketCompanies(
  context: ItemMarketAnalysisContext,
  selectedCompanies: ItemMarketCompany[]
) {
  const { activeCompanyId, companyIds } = context;
  return runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(activeCompanyId, companyIds, "authorized-companies"),
    async () => {
      const [sections, stockGroupResult] = await Promise.all([
        Promise.all(selectedCompanies.map(async (company) => analyzeItemMarketCompany(context, company))),
        listItemMarketStockGroups(companyIds),
      ]);

      return {
        sections,
        stockGroups: stockGroupResult.rows.map((row) => row.name).filter(Boolean),
      };
    }
  );
}
