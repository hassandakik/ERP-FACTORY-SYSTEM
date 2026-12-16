// Extracted from ./registerItemMarketAnalysisRoutes.ts (per-company sections and totals of the item market analysis).
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request } from "express";
import type { z } from "zod";
import { pool } from "../../db";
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

export type ItemMarketCompany = { id: number; code: string; name: string; companyType: string };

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

type ItemMarketSection = {
  company: ItemMarketCompany;
  analysis: Awaited<ReturnType<typeof getItemMarketAnalysis>>;
};

async function loadItemMarketCompanies(companyIds: number[]) {
  const companyResult = await pool.query(
    `SELECT id, code, name, COALESCE(company_type, 'erp') AS company_type
         FROM companies
         WHERE id = ANY($1::int[]) AND active = true`,
    [companyIds]
  );
  return new Map<number, ItemMarketCompany>(
    companyResult.rows.map((row) => [
      Number(row.id),
      {
        id: Number(row.id),
        code: String(row.code || ""),
        name: String(row.name || ""),
        companyType: String(row.company_type || "erp"),
      },
    ])
  );
}

/** The active ERP companies being compared, in request order, or the refusal for the selection. */
export async function selectItemMarketCompanies(
  companyIds: number[]
): Promise<{ status: 403 | 404; message: string } | { selectedCompanies: ItemMarketCompany[] }> {
  const companiesById = await loadItemMarketCompanies(companyIds);

  if (companiesById.size !== companyIds.length) {
    return { status: 404, message: "One or more selected companies could not be found" };
  }

  const selectedCompanies: ItemMarketCompany[] = [];
  for (const id of companyIds) {
    const company = companiesById.get(id);
    if (!company) return { status: 404, message: "One or more selected companies could not be found" };
    selectedCompanies.push(company);
  }
  if (selectedCompanies.some((company) => company.companyType !== "erp")) {
    return { status: 403, message: "Item Market Analysis can only compare ERP companies" };
  }
  return { selectedCompanies };
}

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

function listItemMarketStockGroups(companyIds: number[]) {
  return pool.query<{ name: string }>(
    `SELECT DISTINCT BTRIM(sg.name) AS name
               FROM stock_groups sg
               WHERE sg.company_id = ANY($1::int[])
                 AND sg.deleted_at IS NULL
                 AND COALESCE(sg.active, true) = true
                 AND EXISTS (
                   SELECT 1
                   FROM stock_items si
                   WHERE si.company_id = sg.company_id
                     AND si.stock_group_id = sg.id
                     AND si.deleted_at IS NULL
                 )
               ORDER BY BTRIM(sg.name)`,
    [companyIds]
  );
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

/** Company-tagged rows plus the overall, per-company and Sales Report totals. */
export function summarizeItemMarketSections(sections: ItemMarketSection[]) {
  const rows = sections.flatMap(({ company, analysis }) =>
    analysis.rows.map((row) => ({
      ...row,
      companyId: company.id,
      companyCode: company.code,
      companyName: company.name,
    }))
  );

  const totals = rows.reduce(
    (acc, row) => ({
      importedQty: acc.importedQty + row.importedQty,
      soldQty: acc.soldQty + row.soldQty,
      revenue: acc.revenue + row.revenue,
      profit: acc.profit + row.profit,
    }),
    { importedQty: 0, soldQty: 0, revenue: 0, profit: 0 }
  );

  const companySummaries = sections.map(({ company, analysis }) => ({
    companyId: company.id,
    companyCode: company.code,
    companyName: company.name,
    ...analysis.summary,
  }));

  const salesReportTotals = sections.reduce(
    (acc, { analysis }) => ({
      soldQty: acc.soldQty + analysis.salesReportTotals.soldQty,
      revenue: acc.revenue + analysis.salesReportTotals.revenue,
      profit: acc.profit + analysis.salesReportTotals.profit,
    }),
    { soldQty: 0, revenue: 0, profit: 0 }
  );

  const itemCount = new Set(
    rows.map((row) => row.code.trim().toLocaleUpperCase() || `ID:${row.companyId}:${row.stockItemId}`)
  ).size;

  return { rows, totals, companySummaries, salesReportTotals, itemCount };
}
