import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { isFactoryHubAccessReady } from "../factory/FactoryHubAccessState";
import { API } from "@/lib/api/endpoints";

export function useAccountTabAccess(appMode: string, companyId: number | undefined) {
  const isFactory = appMode === "factory";
  const factoryAccessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, companyId),
    staleTime: 5 * 60000,
    enabled: isFactory && Boolean(companyId),
  });
  const factoryAccessUnresolved = isFactory && !isFactoryHubAccessReady(factoryAccessQuery, companyId);
  const { data: myAccess } = factoryAccessQuery;
  const canUseAccountsTabs = !isFactory || (!factoryAccessUnresolved && myAccess?.hasFactoryAccess === true);
  const hiddenTabs = isFactory ? (myAccess?.hiddenCostFields ?? []) : [];
  const showViewAccounts = canUseAccountsTabs && !hiddenTabs.includes("hide_tab_accounts_view");
  const showFindVoucher = canUseAccountsTabs && !hiddenTabs.includes("hide_tab_accounts_find_voucher");
  return {
    showViewAccounts,
    showFindVoucher,
    unresolvedFactoryAccess: factoryAccessUnresolved ? factoryAccessQuery : null,
  };
}
