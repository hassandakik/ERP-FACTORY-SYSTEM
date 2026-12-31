import { readMhdFactoryStock } from "./readMhdFactoryStock";
import type { MhdPerformance } from "@shared/mhdInventory";
import { pool } from "../../db";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { matchMhdItems, type MhdIdentity } from "../reports/mhdItemMatching";
import { mhdIdentitySql } from "../reports/mhdIdentityQuery";
import { reportLocations, type ItemMarketAnalysisContext } from "../../routes/stats/itemMarketAnalysisCompanySections";
import type { ItemMarketCompany } from "./itemMarketAnalysisCompanySections";

export function readMhdMatches(context: ItemMarketAnalysisContext, companies: ItemMarketCompany[]) {
  const { activeCompanyId, companyIds, filters } = context;
  return runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(
      activeCompanyId,
      companies.map((c) => c.id),
      "authorized-companies"
    ),
    async () => {
      const otwCompanies = new Set<number>();
      const scopes = await Promise.all(
        companies.map(async (company) => {
          const locations = await reportLocations(context, company, otwCompanies);
          return locations.map((location) => ({ company: company.id, location }));
        })
      );
      const pairs = scopes.flat();
      const result = await pool.query<MhdIdentity & { metrics: MhdPerformance }>(mhdIdentitySql, [
        pairs.map((p) => p.company),
        pairs.map((p) => p.location),
        filters.startDate ?? null,
        filters.endDate ?? null,
        [...otwCompanies],
      ]);
      const matches = matchMhdItems(activeCompanyId, companyIds, result.rows);
      const linked = new Set(Object.values(matches.items).flatMap((row) => Object.values(row)));
      const performance: Record<number, MhdPerformance> = {};
      for (const row of result.rows) if (linked.has(row.id)) performance[row.id] = row.metrics;
      const sourceCodes: Record<number, string[]> = {};
      for (const row of result.rows)
        if (row.companyId === activeCompanyId) sourceCodes[row.id] = [row.code, ...row.aliases];
      const factoryStock = await readMhdFactoryStock(context, result.rows);
      return { ...matches, performance, sourceCodes, ...factoryStock };
    }
  );
}
