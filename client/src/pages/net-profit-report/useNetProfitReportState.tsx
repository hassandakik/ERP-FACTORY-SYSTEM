// Extracted from ./NetProfitReport.tsx to keep that module under the source-size cap.
import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { useCompany } from "@/contexts/CompanyContext";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import { formatUsd } from "@/lib/moneyDisplay";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { PERIODS, MONTH_NAMES, getDateRange, type Period } from "./useNetProfitReportStateGetDateRange";
import { StatCard, statToneFromClass } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netProfitReportCatalog, netProfitReportText } from "@/i18n/catalog/net-profit-report";

export { PERIODS, MONTH_NAMES, type Period } from "./useNetProfitReportStateGetDateRange";

export function formatAmount(n: number) {
  return formatUsd(Math.abs(Math.round(n)), 0);
}

function AmountCell({ value, alwaysGreen }: { value: number; alwaysGreen?: boolean }) {
  const displayAmount = useDisplayUsdFormatter();
  const isNeg = value < 0;
  const color = alwaysGreen
    ? "text-success-soft-foreground"
    : isNeg
      ? "text-destructive-soft-foreground"
      : "text-success-soft-foreground";
  return (
    <span className={color}>
      {isNeg ? "-" : ""}
      {displayAmount(Math.abs(value), 0)}
    </span>
  );
}

export function KpiCard({
  title,
  value,
  icon,
  color,
  isProfit,
}: {
  title: string;
  value: number;
  icon: LucideIcon;
  color: string;
  isProfit?: boolean;
}) {
  const displayAmount = useDisplayUsdFormatter();
  const isNeg = value < 0;
  return (
    <StatCard
      compact
      title={title}
      value={`${isNeg ? "-" : ""}${displayAmount(Math.abs(value), 0)}`}
      icon={icon}
      tone={statToneFromClass(color)}
      valueTone={isProfit ? (isNeg ? "destructive" : "success") : "default"}
    />
  );
}

export function AccountSection({
  id,
  title,
  accounts,
  total,
  type,
  badgeColor,
}: {
  id: string;
  title: string;
  accounts: { name: string; debit: number; credit: number; balance: number }[];
  total: number;
  type: "income" | "expense";
  badgeColor: string;
}) {
  const { t, tNode } = useModuleTranslation(netProfitReportCatalog);
  const formatAmount = useDisplayUsdFormatter();
  const [open, setOpen] = useState(false);
  const filteredAccounts = accounts.filter((a) => a.debit !== 0 || a.credit !== 0);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="w-full" data-testid={`toggle-section-${id}`}>
        <div className="flex items-center justify-between p-3 rounded-md hover-elevate cursor-pointer">
          <div className="flex items-center gap-2">
            {open ? (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="w-4 h-4 text-muted-foreground rtl:-scale-x-100" />
            )}
            <Badge className={badgeColor}>{title}</Badge>
            <span className="text-xs text-muted-foreground">
              {tNode("net-profit-report.accounts", { count: filteredAccounts.length })}
            </span>
          </div>
          <span
            className={`font-semibold text-sm ${
              type === "income" ? "text-success-soft-foreground" : "text-destructive-soft-foreground"
            }`}
          >
            {formatAmount(Math.abs(total), 0)}
          </span>
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="ms-6 mt-1 mb-2 border rounded-md overflow-hidden">
          {filteredAccounts.length === 0 ? (
            <p className="text-xs text-muted-foreground italic p-3">
              {t("net-profit-report.noAccountsWithTransactions")}
            </p>
          ) : (
            <MobileCardsTable className="w-full text-sm">
              <thead className="sticky top-0 z-30 bg-muted">
                <ProfitReportHeadRow />
              </thead>
              <tbody>
                {filteredAccounts.map((acc, i: number) => (
                  <tr key={i} className="border-t">
                    <td className="px-3 py-2 text-foreground">{acc.name}</td>
                    <td className="px-3 py-2 text-end text-muted-foreground">{formatAmount(acc.debit, 0)}</td>
                    <td className="px-3 py-2 text-end text-muted-foreground">{formatAmount(acc.credit, 0)}</td>
                    <td className="px-3 py-2 text-end font-medium">
                      <AmountCell value={acc.balance} alwaysGreen={type === "income"} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </MobileCardsTable>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ProfitReportHeadRow() {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  return (
    <tr className="bg-muted/50">
      <th className="text-start px-3 py-2 font-medium text-muted-foreground">{t("net-profit-report.account")}</th>
      <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t("net-profit-report.debit")}</th>
      <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t("net-profit-report.credit")}</th>
      <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t("net-profit-report.net")}</th>
    </tr>
  );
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
      if (customFromDate) return netProfitReportText("net-profit-report.from", { customFromDate });
      if (customToDate) return netProfitReportText("net-profit-report.until", { customToDate });
      return netProfitReportText("net-profit-report.customRange");
    }
    return PERIODS.find((p) => p.value === period)?.label || "This Month";
  }, [period, specificMonth, specificYear, customFromDate, customToDate]);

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
