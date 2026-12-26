/** State and data of the stock movement dialogs: one item at one location by month, then one month in detail. */
import { loadMonthlyMovement, loadMovementDetail } from "@/api/stockTransfersApi";
import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { defined } from "@shared/defined";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import type { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import type { Location, StockItemData } from "../stocktransferorder/types";
import { stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

interface MovementTarget {
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"];
  historyItem: StockItemData | null;
  historyLocation: Location | null;
  open: boolean;
}

// Facets are not offered over stale sensitive history while reauthorizing or after a failed read.

function useMonthlyMovement(
  { selectedCompany, historyItem, historyLocation, open }: MovementTarget,
  historyPeriod: PeriodFilterValue
) {
  const {
    data: loadedHistoryData,
    isLoading: historyPending,
    isFetching: historyFetching,
    isError: historyError,
  } = useQuery<unknown>({
    queryKey: [
      API.locations.list.path,
      historyLocation?.id,
      "stock-items",
      historyItem?.id,
      "monthly-summary",
      {
        companyId: selectedCompany?.id,
        role: selectedCompany?.role,
        startDate: historyPeriod.fromDate,
        endDate: historyPeriod.toDate,
      },
    ],
    queryFn: async ({ signal }) => {
      return loadMonthlyMovement(
        {
          locationId: defined(historyLocation, "history location").id,
          stockItemId: defined(historyItem, "history item").id,
          signal,
        },
        historyPeriod,
        stockTransferOrderText("stock-transfer-order.failedToFetchHistory")
      );
    },
    enabled: !!selectedCompany?.id && open && !!historyItem && !!historyLocation,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const readable = selectedCompany?.id && !historyError && !historyFetching;
  return {
    historyData: readable ? loadedHistoryData : undefined,
    historyLoading: historyPending || historyFetching,
  };
}

function useMovementDetail(
  { selectedCompany, historyItem, historyLocation, open }: MovementTarget,
  detailYear: number,
  detailMonth: number
) {
  const {
    data: loadedDetailData,
    isLoading: detailPending,
    isFetching: detailFetching,
    isError: detailError,
  } = useQuery<unknown>({
    queryKey: [
      API.locations.list.path,
      historyLocation?.id,
      "stock-items",
      historyItem?.id,
      "monthly-detail",
      { companyId: selectedCompany?.id, role: selectedCompany?.role, year: detailYear, month: detailMonth },
    ],
    queryFn: async ({ signal }) => {
      return loadMovementDetail(
        {
          locationId: defined(historyLocation, "history location").id,
          stockItemId: defined(historyItem, "history item").id,
          signal,
        },
        { year: detailYear, month: detailMonth },
        stockTransferOrderText("stock-transfer-order.failedToFetchDetail")
      );
    },
    enabled: !!selectedCompany?.id && open && !!historyItem && !!historyLocation && detailMonth > 0,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const readable = selectedCompany?.id && !detailError && !detailFetching;
  return { detailData: readable ? loadedDetailData : undefined, detailLoading: detailPending || detailFetching };
}

export function useStockMovementDialogs(selectedCompany: ReturnType<typeof useCompany>["selectedCompany"]) {
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [historyItem, setHistoryItem] = useState<StockItemData | null>(null);
  const [historyLocation, setHistoryLocation] = useState<Location | null>(null);
  const [historyPeriod, setHistoryPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("this_year"));

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailYear, setDetailYear] = useState(new Date().getFullYear());
  const [detailMonth, setDetailMonth] = useState(0);
  const [detailMonthName, setDetailMonthName] = useState("");
  const [detailDirection, setDetailDirection] = useState<"in" | "out">("out");

  const { historyData, historyLoading } = useMonthlyMovement(
    { selectedCompany, historyItem, historyLocation, open: historyDialogOpen },
    historyPeriod
  );
  const { detailData, detailLoading } = useMovementDetail(
    { selectedCompany, historyItem, historyLocation, open: detailOpen },
    detailYear,
    detailMonth
  );

  /** Opens the monthly history of one item at one location, for the current year. */
  const openHistory = useCallback((item: StockItemData, location: Location) => {
    setHistoryItem(item);
    setHistoryLocation(location);
    setHistoryPeriod(getDefaultPeriodValue("this_year"));
    setHistoryDialogOpen(true);
  }, []);

  return {
    openHistory,
    history: {
      historyData,
      historyDialogOpen,
      historyItem,
      historyLoading,
      historyLocation,
      historyPeriod,
      setHistoryDialogOpen,
      setHistoryPeriod,
    },
    detail: { detailData, detailDirection, detailLoading, detailMonthName, detailOpen, detailYear, setDetailOpen },
    chooseMonth: { setDetailDirection, setDetailMonth, setDetailMonthName, setDetailOpen, setDetailYear },
  };
}

export type StockMovementDialogsState = ReturnType<typeof useStockMovementDialogs>;
