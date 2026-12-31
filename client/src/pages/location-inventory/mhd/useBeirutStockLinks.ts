import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthenticatedUser } from "@/app/useAuthenticatedUser";
import { useCompany, type Company } from "@/contexts/CompanyContext";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getAppDate } from "@/lib/queryClient";
import type { MhdMatches } from "@shared/mhdInventory";
import type { StockSlice } from "@/lib/api/locationInventoryReads";
import { companyStockRows } from "../companyStockRows";
import { matrixFactoryStock } from "./matrixFactoryStock";
import { mhdQuery } from "./mhdFilters";

/** Which Beirut Factory article each company's item is, refreshed every minute while MHD is open. */
export function useBeirutStockLinks(companies: Company[], activeId: number, enabled: boolean) {
  const { user } = useAuthenticatedUser();
  const { selectedCompany } = useCompany();
  const today = getAppDate();
  const ids = companies.map((company) => company.id);
  const url = mhdQuery(ids, "30", today, today, today);
  const factory = useQuery<MhdMatches>({
    queryKey: erpCompanyDataKey(url ?? "mhd-disabled", activeId, ids, user?.id, selectedCompany?.role),
    enabled: enabled && !!url && selectedCompany?.id === activeId,
    staleTime: 60000,
    refetchInterval: 60000,
    retry: false,
  });
  const current = enabled && !factory.isError && factory.data?.sourceCompanyId === activeId;
  return {
    links: current ? factory.data?.beirutStockLinks : undefined,
    unavailable: enabled && factory.isError,
    retry: () => void factory.refetch(),
  };
}

/** The Beirut stock of every row, worked out before filters so no article counts twice. */
export function useBeirutRowStock(slices: StockSlice[], links: MhdMatches["beirutStockLinks"]) {
  return useMemo(() => (links ? matrixFactoryStock(companyStockRows(slices), links) : undefined), [slices, links]);
}
