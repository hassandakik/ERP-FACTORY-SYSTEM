// Extracted from ./StockItemVouchers.tsx
import { useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useQuery } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { voucherEditPath } from "@/pages/daybook/voucherEditRoute";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { Transaction, VouchersData } from "./StockItemVouchersTypes";
import { stockItemsText } from "@/i18n/catalog/stock-items";

export function useStockItemVouchersState() {
  const { formatDisplayDate } = useDateFormat();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const params = useParams();
  const stockItemId = parseInt(params.id || "0");
  const year = parseInt(params.year || "0");
  const month = parseInt(params.month || "0");
  const [, navigate] = useLocation();
  useEscapeToParent();

  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("this_month"));

  const {
    data: reportData,
    isLoading,
    isError,
    refetch,
  } = useQuery<VouchersData>({
    queryKey: [
      `/api/stock-items/${stockItemId}/vouchers/${year}/${month}`,
      {
        companyId: selectedCompany?.id,
        role: selectedCompany?.role,
        startDate: periodFilter.fromDate,
        endDate: periodFilter.toDate,
      },
    ],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        startDate: periodFilter.fromDate,
        endDate: periodFilter.toDate,
      });
      const res = await fetch(`/api/stock-items/${stockItemId}/vouchers/${year}/${month}?${params}`, { signal });
      if (!res.ok) throw new Error(stockItemsText("stock-items.failedToFetchVouchers"));
      return res.json();
    },
    enabled: !!selectedCompany?.id && stockItemId > 0 && year > 0 && month > 0,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const data = isError ? undefined : reportData;

  const formatNumber = (num: number, decimals = 2) => {
    if (num === 0) return "";
    return num.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  };

  const formatDate = (dateStr: string) => {
    try {
      return formatDisplayDate(new Date(dateStr));
    } catch {
      return dateStr;
    }
  };

  const getTransactionEditUrl = (txn: Transaction): string | null => {
    if (txn.isOpeningBalance) return null;

    const vchType = txn.vchType.toLowerCase();
    if (vchType === "purchase import") {
      const buildTxnPoIdPurchase = () => (txn.poId ? `/purchase-orders/${txn.poId}/edit` : null);
      return buildTxnPoIdPurchase();
    }

    if (vchType === "production" || vchType === "consumption") {
      const voucherType = vchType === "production" ? "Production" : "Consumption";
      const buildTxnVoucherIdEdit = () => (txn.voucherId ? voucherEditPath({ id: txn.voucherId, voucherType }) : null);
      return buildTxnVoucherIdEdit();
    }
    if (vchType.startsWith("pos") || vchType.includes("pos")) {
      const buildTxnVoucherIdPos = () => (txn.voucherId ? `/pos/edit/${txn.voucherId}` : null);
      return buildTxnVoucherIdPos();
    }
    if (vchType.startsWith("stock transfer")) {
      return txn.voucherId ? voucherEditPath({ id: txn.voucherId, voucherType: "Stock Transfer" }) : null;
    }

    if (vchType === "sales") {
      return txn.voucherId ? voucherEditPath({ id: txn.voucherId, voucherType: "Sales" }) : null;
    }

    return null;
  };

  const handleParticularsClick = (txn: Transaction) => {
    const url = getTransactionEditUrl(txn);
    if (url) {
      navigate(url);
    }
  };
  return {
    filterScope: JSON.stringify([
      selectedCompany?.id,
      selectedCompany?.role,
      stockItemId,
      year,
      month,
      periodFilter.fromDate,
      periodFilter.toDate,
    ]),
    formatAmount,
    stockItemId,
    navigate,
    periodFilter,
    setPeriodFilter,
    isLoading,
    isError,
    data,
    refetch,
    formatNumber,
    formatDate,
    getTransactionEditUrl,
    handleParticularsClick,
    year,
    month,
  };
}
