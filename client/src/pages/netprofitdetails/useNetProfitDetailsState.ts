import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import { differenceErpReconciliation } from "@shared/erpNetPositionReconciliation";
// Extracted from ./NetProfitDetails.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { loadNetProfitSnapshots } from "./loadNetProfitSnapshots";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useAccountDisplayOrder } from "@/hooks/useAccountDisplayOrder";
import type { InlineOrderActions } from "@/components/accounts/InlineOrderButtons";
import { differenceNetProfitSection } from "./differenceNetProfitSection";
import { todayStr, type NetProfitData } from "./NetProfitDetailsTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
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
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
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
          closing.equity && opening.equity
            ? differenceNetProfitSection(closing.equity, opening.equity)
            : closing.equity,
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
        netPositionLabel: "Net Position Change (selected period)",
      };
    },
  });

  const isFiltered = !!(fromDate || toDate);

  const sendWhatsApp = useMutation({
    mutationFn: () => {
      const today = toIsoLocalDate(new Date());
      const start =
        fromDate ||
        (() => {
          const d = new Date();
          d.setFullYear(d.getFullYear() - 1);
          return toIsoLocalDate(d);
        })();
      const end = toDate || today;
      return apiRequest("POST", "/api/whatsapp/send-net-position", { startDate: start, endDate: end });
    },
    onSuccess: async (res) => {
      const body = await res.json();
      toast({ title: "Sent via WhatsApp", description: body.message });
    },
    onError: async (err: ClientErrorLike) => {
      const msg = err?.message || "WhatsApp send failed";
      toast({ title: "WhatsApp Error", description: msg, variant: "destructive" });
    },
  });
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
    sendWhatsApp,
    setFxHistorySide,
    setPeriod,
    toDate,
  };
}
