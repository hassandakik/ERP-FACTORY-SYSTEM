import { pool } from "../../db";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { matchMhdItems, type MhdIdentity } from "../../services/reports/mhdItemMatching";
import { mhdIdentitySql } from "../../services/reports/mhdIdentityQuery";
import {
  reportLocations,
  type ItemMarketAnalysisContext,
  type ItemMarketCompany,
} from "./itemMarketAnalysisCompanySections";

export function readMhdMatches(context: ItemMarketAnalysisContext, companies: ItemMarketCompany[]) {
  const { activeCompanyId, companyIds, filters } = context;
  return runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(
      activeCompanyId,
      companies.map((c) => c.id),
      "authorized-companies"
    ),
    async () => {
      const scopes = await Promise.all(
        companies.map(async (company) => {
          const locations = await reportLocations(context, company);
          return locations.map((location) => ({ company: company.id, location }));
        })
      );
      const pairs = scopes.flat();
      const result = await pool.query<MhdIdentity>(mhdIdentitySql, [
        pairs.map((p) => p.company),
        pairs.map((p) => p.location),
        filters.startDate ?? null,
        filters.endDate ?? null,
      ]);
      return matchMhdItems(activeCompanyId, companyIds, result.rows);
    }
  );
}
