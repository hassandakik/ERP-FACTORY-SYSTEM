// Extracted from ./NetProfitReport.tsx to keep that module under the source-size cap.
import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { useCompany } from "@/contexts/CompanyContext";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { formatUsd } from "@/lib/moneyDisplay";
import { PERIODS, MONTH_NAMES, getDateRange, type Period } from "./useNetProfitReportStateGetDateRange";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netProfitReportCatalog } from "@/i18n/catalog/net-profit-report";

export { PERIODS, MONTH_NAMES, type Period } from "./useNetProfitReportStateGetDateRange";

export function formatAmount(n: number) {
  return formatUsd(Math.abs(Math.round(n)), 0);
}

export function useNetProfitReportState() {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  const { selectedCompany } = useCompany();

  const now = new Date();
  const [period, setPeriod] = useState<Period>("today");
  const [specificMonth, setSpecificMonth] = useState<number>(now.getMonth() + 1);
  const [specificYear, setSpecificYear] = useState<number>(now.getFullYear());
  const [customFromDate, setCustomFromDate] = useState<string>("");
  const [customToDate, setCustomToDate] = useState<string>("");
  const [isExporting, setIsExporting] = useState(false);
  const { toast } = useToast();

  const { startDate, endDate } = useMemo(
    () => getDateRange(period, specificMonth, specificYear, customFromDate, customToDate),
    [period, specificMonth, specificYear, customFromDate, customToDate]
  );

  const periodLabel = useMemo(() => {
    if (period === "specific_month") {
      return `${MONTH_NAMES[specificMonth - 1]} ${specificYear}`;
    }
    if (period === "custom_range") {
      if (customFromDate && customToDate) return `${customFromDate} — ${customToDate}`;
      if (customFromDate) return t("net-profit-report.from", { customFromDate });
      if (customToDate) return t("net-profit-report.until", { customToDate });
      return t("net-profit-report.customRange");
    }
    return PERIODS.find((p) => p.value === period)?.label || "This Month";
  }, [period, specificMonth, specificYear, customFromDate, customToDate, t]);

  const queryParams = useMemo(() => buildQueryParams(startDate, endDate), [startDate, endDate]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["/api/reports/net-profit-statement", queryParams, selectedCompany?.id, selectedCompany?.role],
    enabled: !!selectedCompany,
    queryFn: async ({ queryKey, signal }) => {
      const snapshot = captureCompanyReadSnapshot();
      const params = queryKey[1] as string;
      const url = `/api/reports/net-profit-statement${params ? `?${params}` : ""}`;
      const r = await fetch(url, { credentials: "include", signal });
      await throwIfResNotOk(r);
      const result = await r.json();
      assertCompanyReadSnapshot(snapshot);
      if (result.companyId !== selectedCompany?.id) throw new Error(t("net-profit-report.reportCompanyChanged"));
      return result;
    },
  });

  const handleExport = async () => {
    const p = new URLSearchParams();
    if (startDate) p.set("startDate", startDate);
    if (endDate) p.set("endDate", endDate);
    p.set("periodLabel", periodLabel);
    setIsExporting(true);
    try {
      await downloadFromUrl(`/api/reports/net-profit-excel?${p.toString()}`, {
        fileName: exportFileName("net profit report", "xlsx", { from: startDate, to: endDate }),
      });
    } catch (error) {
      toast({
        title: t("net-profit-report.exportFailed"),
        description: error instanceof Error ? error.message : t("net-profit-report.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const lp = data?.leftPane;
  const rp = data?.rightPane;

  const salesTotal = rp?.salesAccounts?.total ?? 0;
  const closingStock = rp?.closingStock?.value ?? 0;
  const openingStock = lp?.openingStock?.value ?? 0;
  const purchasesTotal = lp?.purchaseAccounts?.total ?? 0;
  const directExpTotal = lp?.directExpenses?.total ?? 0;
  const directIncTotal = rp?.directIncomes?.total ?? 0;
  const indirectExpTotal = lp?.indirectExpenses?.total ?? 0;
  const indirectIncTotal = rp?.indirectIncomes?.total ?? 0;

  const totalIncome = salesTotal + directIncTotal + indirectIncTotal + closingStock;
  const totalExpenses = openingStock + purchasesTotal + directExpTotal + indirectExpTotal;
  const netProfit = data?.netProfit ?? totalIncome - totalExpenses;

  const yearOptions = Array.from({ length: 6 }, (_, i) => now.getFullYear() - i);
  return {
    closingStock,
    customFromDate,
    customToDate,
    data,
    directExpTotal,
    directIncTotal,
    error,
    handleExport,
    indirectExpTotal,
    indirectIncTotal,
    isError,
    isExporting,
    isLoading,
    lp,
    netProfit,
    openingStock,
    period,
    periodLabel,
    purchasesTotal,
    refetch,
    rp,
    salesTotal,
    setCustomFromDate,
    setCustomToDate,
    setPeriod,
    setSpecificMonth,
    setSpecificYear,
    specificMonth,
    specificYear,
    totalExpenses,
    totalIncome,
    yearOptions,
  };
}

function buildQueryParams(startDate: string | null, endDate: string | null) {
  const p = new URLSearchParams();
  if (startDate) p.set("startDate", startDate);
  if (endDate) p.set("endDate", endDate);
  return p.toString();
}
