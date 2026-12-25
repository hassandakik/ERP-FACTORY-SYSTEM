/** Types, helpers and the sale-price breakdown for the Item Market Analysis page. */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { StatusBadge as SharedStatusBadge, type StatusKind } from "@/components/StatusBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatNumber } from "@/lib/formatNumber";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemMarketAnalysisCatalog } from "@/i18n/catalog/item-market-analysis";

export interface MarketRow {
  companyId: number;
  companyCode: string;
  companyName: string;
  stockItemId: number;
  code: string;
  name: string;
  stockGroupId: number | null;
  stockGroupName: string | null;
  importCount: number;
  importedQty: number;
  purchaseValue: number | null;
  weightedPurchaseCost: number | null;
  purchaseValueWithOffloading: number | null;
  weightedPurchaseCostWithOffloading: number | null;
  purchaseCurrencies: string[];
  soldQty: number;
  revenue: number;
  historicalCost: number;
  profit: number;
  avgSellingPrice: number;
  profitPerUnit: number;
  marginPct: number;
  marketStatus: "strong" | "watch" | "losing" | "no_sales";
}

export interface SalePriceBreakdownRow {
  activityType: "sale" | "return";
  unitPrice: number;
  quantity: number;
  revenue: number;
  profit: number;
  transactionCount: number;
}

export interface SalePriceBreakdownResponse {
  rows: SalePriceBreakdownRow[];
}

export interface MarketCompanySummary {
  companyId: number;
  companyCode: string;
  companyName: string;
  itemCount: number;
  importedQty: number;
  soldQty: number;
  revenue: number;
  profit: number;
  marginPct: number;
}

export interface MarketResponse {
  salesReportTotals: { soldQty: number; revenue: number; profit: number };
  generatedAt: string;
  rows: MarketRow[];
  stockGroups: string[];
  companySummaries: MarketCompanySummary[];
  summary: {
    itemCount: number;
    importedQty: number;
    soldQty: number;
    revenue: number;
    profit: number;
    marginPct: number;
  };
}

const MARKET_STATUS_BADGE: Record<MarketRow["marketStatus"], { kind: StatusKind; label: string }> = {
  strong: { kind: "success", label: "Strong" },
  losing: { kind: "losing", label: "Losing" },
  watch: { kind: "warning", label: "Watch" },
  no_sales: { kind: "neutral", label: "No sales" },
};

export function StatusBadge({ status }: { status: MarketRow["marketStatus"] }) {
  const badge = MARKET_STATUS_BADGE[status] ?? MARKET_STATUS_BADGE.no_sales;
  return <SharedStatusBadge status={badge.kind} label={badge.label} showIcon={false} />;
}

export type ProfitDirectionFilter = "all" | "gaining" | "losing" | "none";

export const PROFIT_EPSILON = 0.005;

export function normalizeItemCode(code: string) {
  return code.trim().toLocaleUpperCase();
}

export function matchesProfitDirection(profit: number, filter: ProfitDirectionFilter) {
  if (filter === "gaining") return profit > PROFIT_EPSILON;
  if (filter === "losing") return profit < -PROFIT_EPSILON;
  if (filter === "none") return Math.abs(profit) <= PROFIT_EPSILON;
  return true;
}

export function getMarketStatus(soldQty: number, profit: number, marginPct: number): MarketRow["marketStatus"] {
  if (soldQty <= 0) return "no_sales";
  if (profit < 0) return "losing";
  if (marginPct >= 15) return "strong";
  return "watch";
}

export function formatNativePurchase(value: number | null, currencies: string[]) {
  if (value == null) return "—";
  if (currencies.length !== 1) return "Mixed currencies";
  const amount = value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (currencies[0] === "USD") return "$" + amount;
  return currencies[0] === "UNKNOWN" ? amount : `${currencies[0]} ${amount}`;
}

export function MetricCard({ label, value }: { label: string; value: string }) {
  return <StatCard compact title={label} value={value} />;
}

export function SalePriceBreakdown({
  companyId,
  stockItemId,
  startDate,
  endDate,
}: {
  companyId: number;
  stockItemId: number;
  startDate?: string;
  endDate?: string;
}) {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  const { formatAmount } = useCurrencyContext();
  const queryUrl = useMemo(() => {
    const params = new URLSearchParams({
      companyId: String(companyId),
      stockItemId: String(stockItemId),
    });
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    return `/api/reports/item-market-analysis/sale-prices?${params.toString()}`;
  }, [companyId, stockItemId, startDate, endDate]);

  const { data, isLoading, isError } = useQuery<SalePriceBreakdownResponse>({
    queryKey: [queryUrl],
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    refetchOnWindowFocus: false,
  });

  if (isLoading) {
    return <Skeleton className="h-24 w-full" />;
  }

  if (isError) {
    return <div className="p-3 text-xs text-destructive">{t("item-market-analysis.failedLoadSalePrice")}</div>;
  }

  if (!data?.rows.length) {
    return <div className="p-3 text-xs text-muted-foreground">{t("item-market-analysis.noSalePriceHistory")}</div>;
  }

  return (
    <div className="rounded-md border bg-background">
      <div className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
        {t("item-market-analysis.salePriceBreakdown")}
      </div>
      <div className="overflow-x-auto">
        <Table mobileLayout="cards">
          <TypeTableHeader />
          <TableBody>
            {data.rows.map((priceRow) => {
              return (
                <TableRow key={`${priceRow.activityType}:${priceRow.unitPrice}`}>
                  <TableCell>
                    <Badge variant={priceRow.activityType === "return" ? "outline" : "secondary"}>
                      {priceRow.activityType === "return"
                        ? t("item-market-analysis.return")
                        : t("item-market-analysis.sale")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-end font-medium tabular-nums">
                    {formatAmount(priceRow.unitPrice)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{formatNumber(priceRow.quantity)}</TableCell>
                  <TableCell className="text-end tabular-nums">{formatAmount(priceRow.revenue)}</TableCell>
                  <TableCell
                    className={`text-end font-medium tabular-nums ${
                      priceRow.profit < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"
                    }`}
                  >
                    {formatAmount(priceRow.profit)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{formatNumber(priceRow.transactionCount)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function TypeTableHeader() {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{t("item-market-analysis.type")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.soldPrice")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.qty")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.revenue")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.profit")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.transactions")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
