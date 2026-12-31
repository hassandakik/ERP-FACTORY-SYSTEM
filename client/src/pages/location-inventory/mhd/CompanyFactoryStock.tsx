import { useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import type { MhdMatches } from "@shared/mhdInventory";
import { useAuthenticatedUser } from "@/app/useAuthenticatedUser";
import { Button } from "@/components/ui/button";
import { useOptionalCompany, type Company } from "@/contexts/CompanyContext";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { getAppDate } from "@/lib/queryClient";
import { BeirutStockCell, MhdSales } from "./MhdSales";
import type { matrixFactoryTotal } from "./matrixFactoryStock";
import { mhdQuery } from "./mhdFilters";

/** Beirut Factory's stock in hand, matched to the items of the compared companies. */
export function useCompanyFactoryStock(companies: Company[], activeId: number) {
  const mhd = useContext(MhdSales);
  const { user } = useAuthenticatedUser();
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const today = getAppDate();
  const ids = companies.map((company) => company.id);
  const url = mhdQuery(ids, "30", today, today, today);
  const factory = useQuery<MhdMatches>({
    queryKey: erpCompanyDataKey(url ?? "mhd-disabled", activeId, ids, user?.id, selectedCompany?.role),
    enabled: !!mhd && !!url && selectedCompany?.id === activeId,
    staleTime: 60000,
    refetchInterval: 60000,
    retry: false,
  });
  const usable = mhd && !factory.isError && factory.data?.sourceCompanyId === activeId;
  return {
    links: usable ? factory.data?.beirutStockLinks : undefined,
    unavailable: !!mhd && factory.isError,
    retry: () => void factory.refetch(),
  };
}

export function FactoryStockUnavailable({ onRetry }: { onRetry: () => void }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <p className="mb-3 text-muted-foreground" role="status">
      {t("location-inventory.beirutStockUnavailable")}{" "}
      <Button size="sm" variant="outline" onClick={onRetry}>
        {t("location-inventory.retry")}
      </Button>
    </p>
  );
}

export function FactoryStockTotalCell({
  total,
  rowCount,
}: {
  total: ReturnType<typeof matrixFactoryTotal>;
  rowCount: number;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <BeirutStockCell
      total={total.matched ? total.quantity : undefined}
      partial={total.partial}
      title={t("location-inventory.numberCountMatched", { number: total.matched, count: rowCount })}
    />
  );
}
