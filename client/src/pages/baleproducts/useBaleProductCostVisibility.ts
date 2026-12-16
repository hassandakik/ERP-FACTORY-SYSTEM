// Extracted from ./useBaleProductsState.ts
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { apiGet, apiGetFresh, isApiError } from "@/lib/api/request";
import type { FactoryCatalogLanguage } from "@shared/factoryBilingualContract";
import { type TranslationFilter } from "../bale-products-bilingual/BaleProductsBilingualHelpers";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";

export type CatalogView = { language: FactoryCatalogLanguage; search: string; translationFilter: TranslationFilter };

export async function fetchLanguageCatalog<T>(
  path: string,
  language: FactoryCatalogLanguage,
  signal: AbortSignal
): Promise<T[]> {
  const scope = captureCompanyReadSnapshot();
  const data = await apiGetFresh(path, "Could not load catalog", { query: { lang: language }, signal });
  assertCompanyReadSnapshot(scope);
  if (!Array.isArray(data)) throw new Error("Invalid catalog response");
  return data as T[];
}

type FactorySettingsFlags = { hideAvgCost?: boolean; hideSellingPrice?: boolean };
const AVG_RATE_COST_FIELDS = ["inventory_avg_rate", "inventory_total_value", "hide_export_cost_price"] as const;
const SELLING_PRICE_COST_FIELDS = [
  "inventory_sell_price",
  "inventory_sell_value",
  "hide_export_selling_price",
] as const;

/**
 * Which bale-product cost columns this user may see in this company: nothing
 * until the factory grant for the same company is loaded, then the per-user
 * hidden cost fields, the all-costs switch and the factory settings.
 */
export function useBaleProductCostVisibility(companyId: number | undefined) {
  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, companyId),
    enabled: Boolean(companyId),
  });
  const { data: factorySettingsData } = useQuery<FactorySettingsFlags>({
    queryKey: companyQueryKey(API.factory.settings.path, companyId),
    enabled: Boolean(companyId),
    queryFn: () =>
      apiGet<FactorySettingsFlags>(API.factory.settings.path).catch((error) => {
        if (isApiError(error)) return {};
        throw error;
      }),
  });
  const accessReady = Boolean(companyId && myAccess?.companyId === companyId && myAccess?.hasFactoryAccess === true);
  const hiddenFields = accessReady ? (myAccess?.hiddenCostFields ?? []) : [];
  const withheld = !accessReady || myAccess?.hideAllCosts === true;
  const hides = (fields: readonly string[]) => fields.some((field) => hiddenFields.includes(field));
  const hideAvgRate = withheld || hides(AVG_RATE_COST_FIELDS) || Boolean(factorySettingsData?.hideAvgCost);
  const hideSellingPriceBP =
    withheld || hides(SELLING_PRICE_COST_FIELDS) || Boolean(factorySettingsData?.hideSellingPrice);
  return { accessReady, hideAvgRate, hideSellingPriceBP };
}
