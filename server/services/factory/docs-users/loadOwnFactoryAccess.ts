import { db } from "../../../db";
import { factoryUserProfiles, factoryUserPageAccess } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import {
  resolveFactoryEffectiveHiddenFields,
  normalizeFactoryHiddenFields,
  normalizePersistedFactoryPageKeysFailClosed,
} from "@shared/factoryPermissionCatalog";
import { effectiveCustomFactoryPages } from "../../security/customFactoryPageAccess";

interface LoadOwnFactoryAccessInput {
  companyId: number;
  userId: string;
  role: string | undefined;
}

export async function loadOwnFactoryAccess({ companyId, userId, role }: LoadOwnFactoryAccessInput) {
  const [profile] = await db
    .select({
      hasErpAccess: factoryUserProfiles.hasErpAccess,
      hasFactoryAccess: factoryUserProfiles.hasFactoryAccess,
      hiddenCostFields: factoryUserProfiles.hiddenCostFields,
      hideAllCosts: factoryUserProfiles.hideAllCosts,
    })
    .from(factoryUserProfiles)
    .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, userId)));

  const hasErpAccess = profile ? profile.hasErpAccess : true;
  const hasFactoryAccess = profile ? profile.hasFactoryAccess : true;
  const hideAllCosts = profile?.hideAllCosts ?? false;
  const ALL_COST_KEYS = [
    "inventory_avg_rate",
    "inventory_total_value",
    "inventory_sell_price",
    "inventory_sell_value",
    "bale_history_cost_per_kg",
    "bale_history_total_cost",
    "bales_list_cost_per_kg",
    "hide_proforma_price",
  ];
  const profileHiddenFields = resolveFactoryEffectiveHiddenFields(
    normalizeFactoryHiddenFields(profile?.hiddenCostFields)
  );
  const hiddenCostFields = hideAllCosts
    ? Array.from(new Set([...profileHiddenFields, ...ALL_COST_KEYS]))
    : profileHiddenFields;

  const access = await db
    .select({ pageKey: factoryUserPageAccess.pageKey })
    .from(factoryUserPageAccess)
    .where(and(eq(factoryUserPageAccess.companyId, companyId), eq(factoryUserPageAccess.userId, userId)));
  // Factory page restrictions live only in factory_user_page_access; ERP
  // page restrictions use erp_user_page_access. Known legacy Factory keys
  // are canonicalized here; unknown Factory keys stay fail-closed.
  const factoryPageKeys = normalizePersistedFactoryPageKeysFailClosed(access.map((entry) => entry.pageKey));

  const { cacheControl, ...effective } = await effectiveCustomFactoryPages(companyId, userId, role, factoryPageKeys);
  return { cacheControl, effective, hasErpAccess, hasFactoryAccess, hiddenCostFields, hideAllCosts };
}
