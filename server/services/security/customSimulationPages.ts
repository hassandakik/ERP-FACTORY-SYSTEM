import { and, eq } from "drizzle-orm";
import { factoryUserPageAccess, factoryUserProfiles } from "@shared/schema";
import { applyCustomFactoryPageRestriction } from "@shared/customFactoryPages";
import { normalizePersistedFactoryPageKeysFailClosed } from "@shared/factoryPermissionCatalog";
import type { CustomUserType } from "@shared/customUserTypes";
import { db } from "../../db";
import { loadVisibleErpPageKeys } from "./personalAccessReads";

/** Same stored profile and page-list intersection as signed-in Factory access.
 * The actual route may still impose a stricter role, tab or company pin. */
export async function savedSimulationPages(companyId: number, userId: string, entry: CustomUserType) {
  const [[profile], rows, erpPageKeys] = await Promise.all([
    db
      .select({
        hasErpAccess: factoryUserProfiles.hasErpAccess,
        hasFactoryAccess: factoryUserProfiles.hasFactoryAccess,
      })
      .from(factoryUserProfiles)
      .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, userId)))
      .limit(1),
    db
      .select({ pageKey: factoryUserPageAccess.pageKey })
      .from(factoryUserPageAccess)
      .where(and(eq(factoryUserPageAccess.companyId, companyId), eq(factoryUserPageAccess.userId, userId))),
    loadVisibleErpPageKeys(companyId, "Normal User", userId),
  ]);
  const factory = applyCustomFactoryPageRestriction(
    normalizePersistedFactoryPageKeysFailClosed(rows.map((row) => row.pageKey)),
    entry.factoryPages
  );
  return {
    erpPageKeys,
    routePaths: entry.customRoutePaths,
    hasErpAccess: profile?.hasErpAccess ?? true,
    hasFactoryAccess: profile?.hasFactoryAccess ?? true,
    factoryPageKeys: factory.pageKeys,
    factoryFullAccess: factory.fullAccess,
  };
}
