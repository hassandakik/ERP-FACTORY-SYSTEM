import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import { differenceErpReconciliation } from "@shared/erpNetPositionReconciliation";
// Extracted from ./NetProfitDetails.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { loadNetProfitSnapshots } from "./loadNetProfitSnapshots";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useAccountDisplayOrder } from "@/hooks/useAccountDisplayOrder";
import type { InlineOrderActions } from "@/components/accounts/InlineOrderButtons";
import { differenceNetProfitSection } from "./differenceNetProfitSection";
import { todayStr, type NetProfitData } from "./NetProfitDetailsTypes";
import { netprofitdetailsText } from "@/i18n/catalog/netprofitdetails";

export function useNetProfitDetailsState(
  companyId: number | undefined,
  includeReconciliation: boolean,
  roleReady: boolean
) {
  const { formatAmount } = useCurrencyContext();
  const accountOrder = useAccountDisplayOrder();
  const displayLayout = accountOrder.layout;
  const orderActions: InlineOrderActions = {
    canArrange: accountOrder.canArrange,
    arranging: accountOrder.arranging,
    isSaving: accountOrder.isSaving,
    swap: accountOrder.swap,
    move: accountOrder.move,
  };
  const { toast } = useToast();
  const downloadExcel = async (url: string, fileName: string) => {
    try {
      await downloadFromUrl(url, { fileName });
    } catch (error) {
      toast({
        title: netprofitdetailsText("netprofitdetails.exportFailed"),
        description: error instanceof Error ? error.message : netprofitdetailsText("netprofitdetails.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };
  const [period, setPeriod] = useState(() => getDefaultPeriodValue("all_time"));
  const { fromDate, toDate } = period;
  const [fxHistorySide, setFxHistorySide] = useState<"gain" | "loss" | null>(null);
  const clearDates = () => setPeriod(getDefaultPeriodValue("all_time"));
  // A date range shows the CHANGE in balances over the selected period:
  // closing snapshot at To minus opening snapshot immediately before From.
  // A single To date remains an as-of balance sheet.
  const periodEnd = toDate || (fromDate ? todayStr() : "");
  const { data, isPending, isFetching, error, refetch } = useQuery<NetProfitData>({
    queryKey: ["/api/stats/net-profit", companyId, fromDate, periodEnd, includeReconciliation],
    enabled: Boolean(companyId) && roleReady,
    staleTime: 30_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: async (context) => {
      const [closing, opening] = await loadNetProfitSnapshots(context, fromDate, periodEnd, includeReconciliation);
      if (!opening) return closing;
      return differenceNetProfitSnapshots(closing, opening);
    },
  });

  const isFiltered = !!(fromDate || toDate);

  return {
    accountOrder,
    clearDates,
    data,
    displayLayout,
    downloadExcel,
    error,
    formatAmount,
    fromDate,
    fxHistorySide,
    isFiltered,
    isPending,
    isFetching,
    orderActions,
    period,
    refetch,
    setFxHistorySide,
    setPeriod,
    toDate,
  };
}

function differenceNetProfitSnapshots(closing: NetProfitData, opening: NetProfitData): NetProfitData {
  const diff = differencePositionMoney;
  return {
    ...closing,
    maliLedgerBasis:
      closing.maliLedgerBasis !== undefined && opening.maliLedgerBasis !== undefined
        ? closing.maliLedgerBasis - opening.maliLedgerBasis
        : undefined,
    beiraReconciliationBasis:
      closing.beiraReconciliationBasis && opening.beiraReconciliationBasis
        ? {
            opening: diff(closing.beiraReconciliationBasis.opening, opening.beiraReconciliationBasis.opening),
            purchaseAndDutyCost: diff(
              closing.beiraReconciliationBasis.purchaseAndDutyCost,
              opening.beiraReconciliationBasis.purchaseAndDutyCost
            ),
            supplierReclassification: diff(
              closing.beiraReconciliationBasis.supplierReclassification,
              opening.beiraReconciliationBasis.supplierReclassification
            ),
          }
        : undefined,
    erpReconciliation: differenceErpReconciliation(closing.erpReconciliation, opening.erpReconciliation),
    stockAdjustmentNet:
      closing.stockAdjustmentNet !== undefined && opening.stockAdjustmentNet !== undefined
        ? diff(closing.stockAdjustmentNet, opening.stockAdjustmentNet)
        : undefined,
    forUs: differenceNetProfitSection(closing.forUs, opening.forUs),
    onUs: differenceNetProfitSection(closing.onUs, opening.onUs),
    equity:
      closing.equity && opening.equity ? differenceNetProfitSection(closing.equity, opening.equity) : closing.equity,
    income: differenceNetProfitSection(closing.income, opening.income),
    expenses: differenceNetProfitSection(closing.expenses, opening.expenses),
    forUsTotal: diff(closing.forUsTotal, opening.forUsTotal),
    onUsTotal: diff(closing.onUsTotal, opening.onUsTotal),
    netPosition: diff(closing.netPosition, opening.netPosition),
    periodOpeningNetPosition: opening.netPosition,
    periodClosingNetPosition: closing.netPosition,
    totalIncome: diff(closing.totalIncome, opening.totalIncome),
    totalExpenses: diff(closing.totalExpenses, opening.totalExpenses),
    incomeTotal: diff(closing.incomeTotal, opening.incomeTotal),
    expensesTotal: diff(closing.expensesTotal, opening.expensesTotal),
    netProfit: diff(closing.netProfit, opening.netProfit),
    // The realized-profit tile always presents the month containing periodEnd,
    // independently of the balance-sheet custom From date.
    spPosProfit: closing.spPosProfit ?? 0,
    netPositionLabel: netprofitdetailsText("netprofitdetails.netPositionChangeSelected"),
  };
}
