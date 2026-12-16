// Extracted from ./OpeningStockDetail.tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams, useSearch } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { type StockGroupItemsData, type DebugData } from "./OpeningStockDetailHelpers";

export function useOpeningStockDetailState() {
  const [, navigate] = useLocation();
  const params = useParams<{ groupId: string }>();
  useEscapeToParent();
  const searchString = useSearch();
  const { selectedCompany, scopeReady, companyLoading, isSyncingCompany, isCheckingCompanySession } = useCompanyScope();
  const { formatAmount } = useCurrencyContext();
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);

  const searchParams = new URLSearchParams(searchString);
  const groupName = searchParams.get("name") || "Stock Group";

  const groupQuery = useQuery<StockGroupItemsData>({
    queryKey: [
      `/api/reports/opening-stock-summary/${params.groupId}/items`,
      selectedCompany?.id,
      selectedCompany?.role,
    ],
    enabled: scopeReady && !!params.groupId,
  });
  const data = scopeReady && !groupQuery.isFetching && !groupQuery.isError ? groupQuery.data : undefined;
  const isLoading =
    groupQuery.isLoading || groupQuery.isFetching || companyLoading || !!isSyncingCompany || isCheckingCompanySession;
  const isError = groupQuery.isError;
  const refetch = groupQuery.refetch;
  const selectedItem = data?.items.find((i) => i.id === selectedItemId);

  const debugQuery = useQuery<DebugData>({
    queryKey: [`/api/debug/inventory/${selectedItemId}`, selectedCompany?.id, selectedCompany?.role],
    enabled: scopeReady && !!selectedItem,
  });
  const debugLoading = !!selectedItem && (debugQuery.isLoading || debugQuery.isFetching);
  const debugData = buildDebugData(scopeReady, selectedItem, debugQuery);

  // Calculate grand total rates
  const openingRate =
    data?.grandTotal?.opening?.quantity && data.grandTotal.opening.quantity > 0
      ? data.grandTotal.opening.value / data.grandTotal.opening.quantity
      : 0;
  const closingRate =
    data?.grandTotal?.closing?.quantity && data.grandTotal.closing.quantity > 0
      ? data.grandTotal.closing.value / data.grandTotal.closing.quantity
      : 0;

  const handleItemClick = (itemId: number) => {
    setSelectedItemId(itemId);
  };

  return {
    navigate,
    selectedCompany,
    formatAmount,
    selectedItemId,
    setSelectedItemId,
    groupName,
    groupId: params.groupId,
    data,
    isLoading,
    isError,
    refetch,
    debugLoading,
    debugData,
    openingRate,
    closingRate,
    handleItemClick,
    selectedItem,
  };
}

function buildDebugData(
  scopeReady: boolean,
  selectedItem: StockGroupItemsData["items"][number] | undefined,
  debugQuery: import("@tanstack/react-query").UseQueryResult<DebugData, Error>
) {
  return scopeReady &&
    !!selectedItem &&
    !debugQuery.isFetching &&
    !debugQuery.isError &&
    debugQuery.data?.stockItem?.id === selectedItem.id
    ? debugQuery.data
    : undefined;
}
function useCompanyScope() {
  const {
    selectedCompany,
    isLoading: companyLoading,
    isSyncingCompany,
    isCheckingCompanySession,
    error: companyError,
  } = useCompany();
  const isCompanyReady = () =>
    !!selectedCompany?.id && !companyLoading && !isSyncingCompany && !isCheckingCompanySession && !companyError;
  const scopeReady = isCompanyReady();
  return { selectedCompany, scopeReady, companyLoading, isSyncingCompany, isCheckingCompanySession };
}
