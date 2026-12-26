import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { analyticsText } from "@/i18n/catalog/analytics";
import type { SupplierWithStats } from "@/pages/suppliers/supplierDisplay";
import type { SupplierWithBalance } from "@/pages/factory/factory-suppliers/factorySupplierTypes";
import type { AnalyticsLegacyState } from "./useAnalyticsLegacy";
import {
  erpSupplierBalanceRows,
  factorySupplierBalanceRows,
  supplierBalanceTotal,
  withoutZeroBalances,
} from "./supplierBalanceRows";

/** The supplier balances Analytics lists; the total always covers every supplier, hidden ones included. */
export function useSupplierBalances({ appMode, selectedCompany, modeApiRequest }: AnalyticsLegacyState) {
  const [showZero, setShowZero] = useState(false);
  const factory = appMode === "factory";
  const path = factory ? API.factory.suppliersWithBalances.path : API.suppliers.stats.path;
  const {
    data: suppliers = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: [path, selectedCompany?.id, "analytics-supplier-balances"],
    queryFn: async () => {
      const response = await modeApiRequest("GET", factory ? `${path}?includeOtw=false` : path);
      if (!response.ok) throw new Error(analyticsText("analytics.failedToFetchSupplier"));
      if (factory) return factorySupplierBalanceRows((await response.json()) as SupplierWithBalance[]);
      return erpSupplierBalanceRows((await response.json()) as SupplierWithStats[]);
    },
    enabled: selectedCompany?.id != null,
  });

  // A Factory supplier also has a statement balance, so its ledger zero alone does not hide it.
  const nonZero = factory ? suppliers : withoutZeroBalances(suppliers);
  return {
    factory,
    isError,
    isLoading,
    refetch,
    rows: showZero ? suppliers : nonZero,
    showZero,
    toggleZero: () => setShowZero((current) => !current),
    total: supplierBalanceTotal(suppliers),
    zeroCount: suppliers.length - nonZero.length,
  };
}
