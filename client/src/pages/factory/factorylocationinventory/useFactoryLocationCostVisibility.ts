// Extracted from ./useFactoryLocationInventoryViewState.ts to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";

type FactoryCostSettings = { hideSellingPrice?: boolean; hideAvgCost?: boolean };

function isCostFieldHidden(settingHidden: boolean | undefined, perUserHidden: string[], keys: string[]) {
  return !!settingHidden || keys.some((key) => perUserHidden.includes(key));
}

/** Combine company-scoped access with factory settings to decide which cost fields are hidden. */
export function resolveLocationCostVisibility(
  myAccess: FactoryMyAccess | undefined,
  companyId: number | undefined,
  settings: FactoryCostSettings | undefined
) {
  // Do not apply permission data from a different selected company.
  const scopedAccess = myAccess?.companyId === companyId ? myAccess : undefined;
  const perUserHidden = scopedAccess?.hiddenCostFields ?? [];
  const noCostAccess = !scopedAccess || !scopedAccess.hasFactoryAccess || scopedAccess.hideAllCosts;
  const hideSellingPrice =
    noCostAccess ||
    isCostFieldHidden(settings?.hideSellingPrice, perUserHidden, [
      "inventory_sell_price",
      "inventory_sell_value",
      "hide_export_selling_price",
    ]);
  const hideAvgCost =
    noCostAccess ||
    isCostFieldHidden(settings?.hideAvgCost, perUserHidden, [
      "inventory_avg_rate",
      "inventory_total_value",
      "hide_export_cost_price",
    ]);
  return { hideSellingPrice, hideAvgCost };
}

/** Company-scoped access and settings queries that drive cost-field visibility. */
export function useFactoryLocationCostVisibility(companyId: number | undefined) {
  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, companyId),
    enabled: Boolean(companyId),
  });

  const { data: factorySettingsData } = useQuery<FactoryCostSettings>({
    queryKey: companyQueryKey(API.factory.settings.path, companyId),
    enabled: Boolean(companyId),
    queryFn: async () => {
      const res = await fetch(API.factory.settings.path, { credentials: "include" });
      return res.ok ? res.json() : {};
    },
  });
  const { hideSellingPrice, hideAvgCost } = resolveLocationCostVisibility(myAccess, companyId, factorySettingsData);
  return { myAccess, hideSellingPrice, hideAvgCost };
}
