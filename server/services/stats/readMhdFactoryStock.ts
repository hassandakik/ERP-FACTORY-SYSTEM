import type { MhdFactoryLink } from "@shared/mhdInventory";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { pool } from "../../db";
import { isFactoryPrivilegedRole } from "../../lib/factoryAccessControl";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { storage } from "../../storage";
import { getAuthoritativeAvailableStockSnapshot } from "../factory/authoritativeAvailableStock";
import { normalizeStockArticleCode } from "../factory/authoritativeStockPatch";
import { matchMhdItems, type MhdIdentity } from "../reports/mhdItemMatching";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import type { ItemMarketAnalysisContext } from "../../routes/stats/itemMarketAnalysisCompanySections";

// Factory stock is a current, separate reference, never part of ERP sales or coverage.
export async function readMhdFactoryStock(context: ItemMarketAnalysisContext, rows: MhdIdentity[]) {
  const { userId, activeCompanyId, activeRole } = context;
  const factories = await pool.query<{ id: number }>(
    "SELECT id FROM companies WHERE active AND company_type = 'factory' AND code = 'HMDINTT'"
  );
  const factory = factories.rows[0];
  if (!factory || factories.rows.length !== 1 || !(await getAccessibleCompanyIds(userId)).has(factory.id))
    return undefined;

  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(factory.id), async () => {
    const assignment = await storage.getUserCompanyRole(userId, factory.id);
    const role = assignment?.role ?? (hasRolePermission(activeRole, "system.developer") ? "Developer" : null);
    if (!isFactoryPrivilegedRole(role)) return undefined;

    const [catalog, snapshot] = await Promise.all([
      pool.query<{ id: number; code: string; article_code: string }>(
        `SELECT id, code, article_code FROM factory_bale_products
         WHERE company_id = $1 AND deleted_at IS NULL AND btrim(article_code) <> ''`,
        [factory.id]
      ),
      getAuthoritativeAvailableStockSnapshot(factory.id, null),
    ]);
    const products = catalog.rows.map((p) => ({
      companyId: factory.id,
      id: p.id,
      code: p.article_code,
      aliases: [p.code ?? ""],
    }));
    const counts = new Map(
      products.map(
        (p) => [p.id, snapshot.byArticleCode.get(normalizeStockArticleCode(p.code))?.baleCount ?? 0] as const
      )
    );
    const result: Record<number, number | "conflict"> = {};
    const links: Record<number, Record<number, MhdFactoryLink>> = {};
    for (const companyId of new Set(rows.map((row) => row.companyId))) {
      const sources = rows.filter((row) => row.companyId === companyId);
      const { items } = matchMhdItems(companyId, [factory.id], [...sources, ...products]);
      const byItem: Record<number, MhdFactoryLink> = {};
      for (const source of sources) {
        const link = items[source.id]?.[factory.id];
        if (link === "conflict") byItem[source.id] = link;
        else if (typeof link === "number") byItem[source.id] = { productId: link, quantity: counts.get(link) ?? 0 };
        if (companyId === activeCompanyId && byItem[source.id] !== undefined) {
          const match = byItem[source.id];
          result[source.id] = match === "conflict" ? match : match.quantity;
        }
      }
      links[companyId] = byItem;
    }
    return { beirutStock: result, beirutStockLinks: links };
  });
}
