import { defined } from "@shared/defined";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
// Extracted from ./StockInSalesReportDetail.tsx: state, queries and handlers for StockInSalesReportDetail.
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { formatNumber } from "@/lib/formatNumber";
import { readStockFlowHistory } from "./readStockFlowHistory";
import {
  EMPTY_METRICS,
  groupStockInRows,
  groupSalesRows,
  type DetailResponse,
  type StockAdjustmentRow,
} from "./StockInSalesReportDetailModelHelpers";
import { stockFlowSummaryRows } from "./stockFlowSummaryRows";
import { stockInSalesReportText as text, stockInSalesReportText } from "@/i18n/catalog/stock-in-sales-report";
export {
  EMPTY_METRICS,
  sumMap,
  mapToBreakdown,
  groupStockInRows,
  groupSalesRows,
  breakdownTitle,
  profitClassName,
  type StockAdjustmentRow,
  type PagedRows,
  type DetailResponse,
  type GroupedStockInRow,
  type GroupedSalesRow,
} from "./StockInSalesReportDetailModelHelpers";

const directionLabel = (direction: string) =>
  stockInSalesReportText(direction === "In" ? "stock-in-sales-report.stockIn" : "stock-in-sales-report.stockOut");

export function useStockInSalesReportDetailModel() {
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const projection = useUsdReportProjection();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const [isExporting, setIsExporting] = useState(false);

  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const startDate = params.get("startDate") || "";
  const endDate = params.get("endDate") || "";
  const periodLabel = params.get("periodLabel") || `${startDate} – ${endDate}`;
  const locationIds = params.get("locationIds") || "";
  const stockGroupIds = params.get("stockGroupIds") || "";
  const search = params.get("search") || "";

  const baseParams = useMemo(() => {
    const query = new URLSearchParams({ startDate, endDate });
    if (locationIds) query.set("locationIds", locationIds);
    if (stockGroupIds) query.set("stockGroupIds", stockGroupIds);
    if (search) query.set("search", search);
    return query;
  }, [startDate, endDate, locationIds, stockGroupIds, search]);

  const queryUrl = useMemo(() => {
    const query = new URLSearchParams(baseParams);
    return `/api/reports/stock-in-sales/detail?${query.toString()}`;
  }, [baseParams]);

  const {
    data: loaded,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery<DetailResponse, Error>({
    queryKey: [queryUrl, selectedCompany?.id, selectedCompany?.role, "complete-history"],
    queryFn: ({ signal }) => readStockFlowHistory(queryUrl, defined(selectedCompany, "selected company").id, signal),
    enabled: !!selectedCompany?.id && !!startDate && !!endDate,
    staleTime: 30_000,
  });

  const data = isError ? undefined : loaded;
  const groupedStockIn = useMemo(() => groupStockInRows(data?.stockIn.rows || []), [data?.stockIn.rows]);
  const groupedSales = useMemo(() => groupSalesRows(data?.stockOut.rows || []), [data?.stockOut.rows]);
  const adjustmentRows = useMemo(() => data?.adjustments?.rows || [], [data?.adjustments?.rows]);
  const stockInTotals = useMemo(
    () =>
      groupedStockIn.reduce(
        (totals, row) => ({
          quantity: totals.quantity + row.quantity,
          value: totals.value + row.totalValue,
        }),
        { quantity: 0, value: 0 }
      ),
    [groupedStockIn]
  );
  const salesTotals = useMemo(
    () =>
      groupedSales.reduce(
        (totals, row) => ({
          quantity: totals.quantity + row.quantity,
          value: totals.value + row.totalValue,
          totalProfit: totals.totalProfit + row.totalProfit,
        }),
        { quantity: 0, value: 0, totalProfit: 0 }
      ),
    [groupedSales]
  );
  const adjustmentTotals = useMemo(() => buildAdjustmentTotals(adjustmentRows), [adjustmentRows]);

  const summary = data?.summary ?? EMPTY_METRICS;
  const roundedMoney = (value: number) => (value < 0 ? `-${formatAmount(Math.abs(value))}` : formatAmount(value));
  const rate = (value: number) => {
    const converted = projection.amount(value);
    if (projection.currencyCode !== "USD" && converted !== null) {
      // Preserve Mali's existing report-rate precision rather than changing
      // CFA presentation as a side effect of introducing ZMW.
      if (projection.currencyCode === "CFA") return `CFA ${formatNumber(converted, 2)}`;
      return formatMoneyDisplay(converted, { currency: projection.currencyCode });
    }
    return `$ ${formatNumber(value, 2)}`;
  };
  const displayDate = (value: string) => {
    try {
      return formatDisplayDate(parseISO(value));
    } catch {
      return value;
    }
  };

  const exportExcel = async () => {
    setIsExporting(true);
    try {
      if (!data || isFetching || isError)
        throw new Error(stockInSalesReportText("stock-in-sales-report.loadTheCompleteReport"));
      const exportData = data;
      const stockIn = groupStockInRows(exportData.stockIn.rows);
      const sales = groupSalesRows(exportData.stockOut.rows);
      const adjustments = exportData.adjustments?.rows || [];
      const summaryRows = stockFlowSummaryRows(exportData.summary, periodLabel, projection);
      const stockInRows = stockIn.map((row) => ({
        Dates: row.dates.join(", "),
        Containers: row.containers.map((entry) => entry.name + " (" + formatNumber(entry.quantity, 0) + ")").join(", "),
        Locations: row.locations.map((entry) => entry.name + " (" + formatNumber(entry.quantity, 0) + ")").join(", "),
        Item: row.stockItemName,
        Qty: row.quantity,
        "Avg Rate": projection.amount(row.avgRate),
        Value: projection.amount(row.totalValue),
      }));
      const adjustmentRows = adjustments.map((row) => ({
        Date: row.activityDate,
        Voucher: row.voucherNumber,
        Type: row.adjustmentType,
        Direction: directionLabel(row.direction),
        Location: row.locationName,
        Item: row.stockItemName,
        Qty: row.quantity,
        Rate: projection.amount(row.unitRate),
        Value: projection.amount(row.totalValue),
      }));
      const salesRows = sales.map((row) => ({
        Date: row.activityDate,
        Locations: row.locations.map((entry) => entry.name + " (" + formatNumber(entry.quantity, 0) + ")").join(", "),
        Item: row.stockItemName,
        Qty: row.quantity,
        "Avg Rate": projection.amount(row.avgRate),
        Value: projection.amount(row.totalValue),
        "Profit / Bale": projection.amount(row.profitPerBale),
        "Total Profit": projection.amount(row.totalProfit),
      }));
      const { columnsFromOperationalRows, exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
      const money = {
        "Avg Rate": "money" as const,
        Rate: "money" as const,
        Value: "money" as const,
        "Profit / Bale": "money" as const,
        "Total Profit": "money" as const,
        Qty: "decimal" as const,
      };
      const safeLabel = periodLabel.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "");
      await exportOperationalWorkbook({
        title: stockInSalesReportText("stock-in-sales-report.stockFlowDetails"),
        companyName: selectedCompany?.name,
        currencyCode: projection.currencyCode,
        fileName: "stock-flow-detail-" + (safeLabel || format(new Date(), "yyyy-MM-dd")) + ".xlsx",
        filters: [
          { label: stockInSalesReportText("stock-in-sales-report.period"), value: periodLabel },
          { label: text("stock-in-sales-report.monetaryDisplayCurrency"), value: projection.currencyCode },
          { label: stockInSalesReportText("stock-in-sales-report.locations"), value: locationIds || "All" },
          { label: stockInSalesReportText("stock-in-sales-report.stockGroups"), value: stockGroupIds || "All" },
          { label: stockInSalesReportText("stock-in-sales-report.search"), value: search || "All" },
        ],
        sheets: [
          {
            name: "Summary",
            rows: summaryRows,
            columns: columnsFromOperationalRows(summaryRows, {
              orderedHeaders: ["metric", "value"],
            }),
          },
          {
            name: "Container Stock In",
            rows: stockInRows,
            columns: columnsFromOperationalRows(stockInRows, {
              orderedHeaders: ["Dates", "Containers", "Locations", "Item", "Qty", "Avg Rate", "Value"],
              types: money,
            }),
          },
          {
            name: "Stock Adjustments",
            rows: adjustmentRows,
            columns: columnsFromOperationalRows(adjustmentRows, {
              orderedHeaders: ["Date", "Voucher", "Type", "Direction", "Location", "Item", "Qty", "Rate", "Value"],
              types: money,
            }),
          },
          {
            name: "Sales",
            rows: salesRows,
            columns: columnsFromOperationalRows(salesRows, {
              orderedHeaders: [
                "Date",
                "Locations",
                "Item",
                "Qty",
                "Avg Rate",
                "Value",
                "Profit / Bale",
                "Total Profit",
              ],
              types: money,
            }),
          },
        ],
      });
    } catch (exportError: unknown) {
      toast({
        title: stockInSalesReportText("stock-in-sales-report.exportFailed"),
        description:
          (exportError instanceof Error ? exportError.message : "") ||
          stockInSalesReportText("stock-in-sales-report.unableToCreateThe"),
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  return {
    detailScopeKey: queryUrl,
    selectedCompany,
    filterScope: queryUrl,
    formatAmount,
    isExporting,
    startDate,
    endDate,
    periodLabel,
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
    groupedStockIn,
    groupedSales,
    adjustmentRows,
    stockInTotals,
    salesTotals,
    adjustmentTotals,
    summary,
    roundedMoney,
    rate,
    displayDate,
    exportExcel,
  };
}

export type StockInSalesReportDetailModel = ReturnType<typeof useStockInSalesReportDetailModel>;

function buildAdjustmentTotals(adjustmentRows: StockAdjustmentRow[]): {
  inQty: number;
  inValue: number;
  outQty: number;
  outValue: number;
} {
  return adjustmentRows.reduce(
    (totals, row) => {
      if (row.direction === "In") {
        totals.inQty += Number(row.quantity || 0);
        totals.inValue += Number(row.totalValue || 0);
      } else {
        totals.outQty += Number(row.quantity || 0);
        totals.outValue += Number(row.totalValue || 0);
      }
      return totals;
    },
    { inQty: 0, inValue: 0, outQty: 0, outValue: 0 }
  );
}
