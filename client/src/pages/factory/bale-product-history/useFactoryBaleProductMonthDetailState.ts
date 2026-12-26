import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryBaleProductMonthDetail.tsx
import { searchAny } from "@shared/searchNormalization";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useParams, useLocation } from "wouter";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { getBaleHistoryDisplayStatus } from "./BaleHistoryStatusBadge";
import { useState } from "react";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { type WeightEditBale } from "@/components/BaleWeightEditDialog";
import type { BaleDetailResponse } from "./types";
import { API } from "@/lib/api/endpoints";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { baleHistoryColumns } from "./baleHistoryColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

const useView = scopedHistoryViewState("factory-bale-month");

export function useFactoryBaleProductMonthDetailState() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const params = useParams();
  const [, navigate] = useLocation();
  const { formatDisplayDate } = useDateFormat();
  const { formatAmount } = useCurrencyContext();
  const queryClient = useQueryClient();
  const { selectedCompany } = useCompany();
  useEscapeToParent();

  const productId = params.productId || "0";
  const locationId = params.locationId || "0";
  const year = params.year || String(new Date().getFullYear());
  const month = params.month || "1";
  const backPath = `/factory/bale-product-history/${productId}/${locationId}/${year}`;

  const [searchTerm, setSearchTerm] = useView("searchTerm", "");
  const [statusFilter, setStatusFilter] = useView("statusFilter", "all");
  const [weightEditBale, setWeightEditBale] = useState<WeightEditBale | null>(null);

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const accessReady = Boolean(
    selectedCompany?.id && myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
  );
  const hiddenCost =
    accessReady && myAccess?.hideAllCosts !== true
      ? (myAccess?.hiddenCostFields ?? [])
      : ["bale_history_cost_per_kg", "bale_history_total_cost"];
  const buildUseQueryInput = () => ({
    queryKey: companyQueryKey(
      "/api/factory/bale-product-history",
      selectedCompany?.id,
      productId,
      locationId,
      year,
      month
    ),
    queryFn: async () => {
      const response = await fetch(`/api/factory/bale-product-history/${productId}/${locationId}/${year}/${month}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(t("factory-production.failedToFetch"));
      return response.json();
    },
    enabled:
      Boolean(selectedCompany?.id) &&
      parseInt(productId) > 0 &&
      parseInt(locationId) > 0 &&
      parseInt(year) > 0 &&
      parseInt(month) > 0,
  });
  const { data: responseData, isLoading, isError, refetch } = useQuery<BaleDetailResponse>(buildUseQueryInput());

  const data = responseData?.bales;
  const sellingPricePerBale = parseFloat(responseData?.sellingPrice || "0");

  const toolbarData = (data || []).filter((bale) => {
    const effectiveStatus = getBaleHistoryDisplayStatus(bale);
    if (statusFilter !== "all" && effectiveStatus !== statusFilter) return false;
    if (searchTerm) {
      if (!searchAny(searchTerm, bale.baleCode, bale.referenceNumber)) return false;
    }
    return true;
  });
  const columnRules = useToolbarColumnRules(
    toolbarData,
    baleHistoryColumns,
    JSON.stringify(["factory-bale-month", selectedCompany?.id, productId, locationId, year, month]),
    "factory-bale-month",
    t("factory-production.baleDetails5")
  );
  const filteredData = columnRules.filteredRows;

  const monthNames = buildMonthNames();
  const monthName = monthNames[parseInt(month)] || month;

  const formatDateTime = createFormatDateTime({ formatDisplayDate });

  const handleWeightSuccess = () => {
    void queryClient.invalidateQueries({
      queryKey: companyQueryKey(
        "/api/factory/bale-product-history",
        selectedCompany?.id,
        productId,
        locationId,
        year,
        month
      ),
    });
    void queryClient.invalidateQueries({
      queryKey: companyQueryKey("/api/factory/bale-product-history", selectedCompany?.id, productId, locationId, year),
    });
  };
  return {
    navigate,
    formatAmount,
    productId,
    locationId,
    year,
    backPath,
    searchTerm,
    setSearchTerm,
    statusFilter,
    setStatusFilter,
    weightEditBale,
    setWeightEditBale,
    hiddenCost,
    isLoading,
    isError,
    responseData,
    refetch,
    data,
    sellingPricePerBale,
    filteredData,
    columnRules,
    monthName,
    formatDateTime,
    handleWeightSuccess,
  };
}

function buildMonthNames() {
  return [
    "",
    factoryProductionText("factory-production.january"),
    factoryProductionText("factory-production.february"),
    factoryProductionText("factory-production.march"),
    factoryProductionText("factory-production.april"),
    factoryProductionText("factory-production.may"),
    factoryProductionText("factory-production.june"),
    factoryProductionText("factory-production.july"),
    factoryProductionText("factory-production.august"),
    factoryProductionText("factory-production.september"),
    factoryProductionText("factory-production.october"),
    factoryProductionText("factory-production.november"),
    factoryProductionText("factory-production.december"),
  ];
}

function createFormatDateTime({
  formatDisplayDate,
}: {
  formatDisplayDate: ReturnType<typeof useDateFormat>["formatDisplayDate"];
}) {
  return (dateStr: string) => {
    const d = new Date(dateStr);
    const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    return `${formatDisplayDate(d)} ${time}`;
  };
}
