import type { Request } from "express";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { companies, locations, userCompanyRoles, userLocations } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { MANAGEMENT_ROLES } from "@shared/roleGroups";
import type { StockReportOptions } from "@shared/stockSummaryProfitability";
import { db } from "../../../db";
import { HttpError } from "../../../lib/httpHandlers";
import { canAccess } from "../../../lib/permissionHelpers";
import { getAccessibleCompanyIds } from "../../../security/companyAccessBoundary";
import {
  getActiveCompanyPermissionContext,
  permissionContextFromRoleRows,
  type ActiveCompanyPermissionContext,
} from "../../security/activeCompanyPermissionContext";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../security/databaseScopeRuntimeContext";
import { loadErpReportHiddenFields } from "../../security/filterReportReadAccess";
import { reportFinancialFieldsAllowed } from "../../security/filterReportReadPolicy";
import { loadUserPermissionMap } from "../../security/userFeatureOverrideStore";
import { bucketBy } from "./reportTotals";

const REQUIRED_KEYS = [
  ...["mod_analytics", "page_sales_report", "fld_cost_price", "fld_total_value", "fld_sell_price"],
  "fld_profit_margin",
];
const HIDDEN_FIELDS = ["stock_rates", "voucher_amounts", "sales_profit_cost", "analytics_financials"];
/** One set of figures for the whole company: there is no part of it to show to someone tied to a location. */
const WITHOUT_LOCATIONS = new Set(["factory", "factory_v2", "properties"]);

export interface ReadableCompany {
  companyId: number;
  name: string;
  companyType: string;
  locations: { id: number; name: string }[];
  /** False when some of the company's locations are closed to this user. */
  wholeCompany: boolean;
}

type CompanyRow = { id: number; name: string; companyType: string | null };
type LocationRow = { id: number; name: string; companyId: number };

/** Every figure of the report is financial, so all of these rights are needed, in each company on its own. */
async function mayReadFigures(role: ActiveCompanyPermissionContext, hidden: readonly string[]): Promise<boolean> {
  if (hasRolePermission(role.role, "pos.terminal")) return false;
  if (hasRolePermission(role.role, "system.admin")) return true;
  const permissions = await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(role.companyId), () =>
    loadUserPermissionMap(role.companyId, role.role, role.userId)
  );
  const granted = REQUIRED_KEYS.every((key) => canAccess(role.role, key, permissions));
  return reportFinancialFieldsAllowed(granted, hidden, HIDDEN_FIELDS);
}

/** Null: every location. The same rule as the Stock In & Sales report. */
function assignedLocations(
  role: ActiveCompanyPermissionContext,
  assignments: readonly { companyId: number; locationId: number }[]
): ReadonlySet<number> | null {
  if (role.assignedLocationId !== null) return new Set([role.assignedLocationId]);
  if (MANAGEMENT_ROLES.has(role.role)) return null;
  return new Set(assignments.filter((row) => row.companyId === role.companyId).map((row) => row.locationId));
}

function readableCompany(
  company: CompanyRow,
  own: readonly LocationRow[],
  assigned: ReadonlySet<number> | null
): ReadableCompany | null {
  const companyType = company.companyType ?? "erp";
  const base = { companyId: company.id, name: company.name, companyType };
  if (WITHOUT_LOCATIONS.has(companyType)) return assigned ? null : { ...base, locations: [], wholeCompany: true };
  const allowed = own.filter((location) => !assigned || assigned.has(location.id));
  if (!allowed.length && assigned) return null;
  return {
    ...base,
    locations: allowed.map(({ id, name }) => ({ id, name })),
    wholeCompany: allowed.length === own.length,
  };
}

async function readScopeRows(userId: string, companyIds: number[]) {
  const roles = await db.select().from(userCompanyRoles).where(eq(userCompanyRoles.userId, userId));
  const active = await db
    .select({ id: companies.id, name: companies.name, companyType: companies.companyType })
    .from(companies)
    .where(and(inArray(companies.id, companyIds), eq(companies.active, true)))
    .orderBy(asc(companies.name));
  const places = await db
    .select({ id: locations.id, name: locations.name, companyId: locations.companyId })
    .from(locations)
    .where(and(inArray(locations.companyId, companyIds), isNull(locations.deletedAt)))
    .orderBy(asc(locations.name));
  const assignments = await db
    .select({ companyId: userLocations.companyId, locationId: userLocations.locationId })
    .from(userLocations)
    .where(eq(userLocations.userId, userId));
  return { roles, active, places: bucketBy(places, (place) => String(place.companyId)), assignments };
}

/** The companies and locations whose figures the signed-in user may read, each by the user's role in that company. */
export async function readableCompanies(req: Request): Promise<{ companyId: number; companies: ReadableCompany[] }> {
  const context = await getActiveCompanyPermissionContext(req);
  const accessible = [...(await getAccessibleCompanyIds(context.userId))];
  const scope = createTenantDatabaseScope(context.companyId, accessible, "authorized-companies");
  const { roles, active, places, assignments } = await runWithDatabaseScopeRuntimeContext(scope, () =>
    readScopeRows(context.userId, accessible)
  );
  const hidden = await loadErpReportHiddenFields(context.userId);
  const readable: ReadableCompany[] = [];
  for (const company of active) {
    const role = permissionContextFromRoleRows(context.userId, company.id, roles);
    if (!role || !(await mayReadFigures(role, hidden))) continue;
    const found = readableCompany(company, places.get(String(company.id)) ?? [], assignedLocations(role, assignments));
    if (found) readable.push(found);
  }
  return { companyId: context.companyId, companies: readable };
}

export interface RequestedScope {
  companyIds: readonly number[];
  locationIds: readonly number[];
}

export interface CompanyScope {
  companyId: number;
  locationIds: number[];
  wholeCompany: boolean;
}

const refuse = (message: string, code: string) => new HttpError(403, message, code);

/**
 * Without a choice the report is about the active company. A location narrows
 * only its own company; the other chosen companies stay whole.
 */
export function chooseScope(
  access: { companyId: number; companies: readonly ReadableCompany[] },
  requested: RequestedScope
): CompanyScope[] {
  const companyIds = requested.companyIds.length ? [...new Set(requested.companyIds)] : [access.companyId];
  const chosen = companyIds.map((id) => access.companies.find((company) => company.companyId === id));
  if (chosen.some((company) => !company)) {
    throw refuse("You cannot see the stock value and profit of this company.", "STOCK_REPORT_COMPANY_DENIED");
  }
  const picked = chosen.flatMap((company) => company ?? []);
  const locationIds = new Set(requested.locationIds);
  const known = new Set(picked.flatMap((company) => company.locations.map((location) => location.id)));
  if ([...locationIds].some((id) => !known.has(id))) {
    throw refuse("You cannot see one of the chosen locations.", "STOCK_REPORT_LOCATION_DENIED");
  }
  return picked.map((company) => {
    const narrowed = company.locations.filter((location) => locationIds.has(location.id));
    const used = narrowed.length ? narrowed : company.locations;
    return {
      companyId: company.companyId,
      locationIds: used.map((location) => location.id),
      wholeCompany: company.wholeCompany && used.length === company.locations.length,
    };
  });
}

export function reportOptions(access: Awaited<ReturnType<typeof readableCompanies>>): StockReportOptions {
  return {
    activeCompanyId: access.companyId,
    companies: access.companies.map(({ companyId, name, companyType, locations: places }) => ({
      ...{ companyId, name, companyType },
      locations: places,
    })),
  };
}
