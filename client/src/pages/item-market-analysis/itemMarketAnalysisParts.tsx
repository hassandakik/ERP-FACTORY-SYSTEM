/** Types, helpers and the sale-price breakdown for the Item Market Analysis page. */
import { DataTable } from "@/components/ui/data-table";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { StatusBadge as SharedStatusBadge, type StatusKind } from "@/components/StatusBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { type Currency, useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatUsd } from "@/lib/moneyDisplay";
import { formatNumber } from "@/lib/format";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemMarketAnalysisCatalog, itemMarketAnalysisText } from "@/i18n/catalog/item-market-analysis";
import { sumRows } from "@/lib/sumRows";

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
  strong: {
    kind: "success",
    get label() {
      return itemMarketAnalysisText("item-market-analysis.strong");
    },
  },
  losing: {
    kind: "losing",
    get label() {
      return itemMarketAnalysisText("item-market-analysis.losing");
    },
  },
  watch: {
    kind: "warning",
    get label() {
      return itemMarketAnalysisText("item-market-analysis.watch");
    },
  },
  no_sales: {
    kind: "neutral",
    get label() {
      return itemMarketAnalysisText("item-market-analysis.noSales");
    },
  },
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
  if (currencies.length !== 1) return itemMarketAnalysisText("item-market-analysis.mixedCurrencies");
  if (currencies[0] === "USD") return formatUsd(value, 0, 2);
  const amount = value.toLocaleString(undefined, { maximumFractionDigits: 2 });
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
        <ItemPriceTable data={data} formatAmount={formatAmount} />
      </div>
    </div>
  );
}

function ItemPriceTable({
  data,
  formatAmount,
}: {
  data: SalePriceBreakdownResponse;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
}) {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  return (
    <DataTable
      rows={data.rows}
      rowKey={(priceRow) => `${priceRow.activityType}:${priceRow.unitPrice}`}
      columns={[
        {
          id: "type",
          header: t("item-market-analysis.type"),
          cell: (priceRow) => (
            <Badge variant={priceRow.activityType === "return" ? "outline" : "secondary"}>
              {priceRow.activityType === "return" ? t("item-market-analysis.return") : t("item-market-analysis.sale")}
            </Badge>
          ),
        },
        {
          id: "soldPrice",
          header: t("item-market-analysis.soldPrice"),
          align: "end",
          className: "font-medium tabular-nums",
          cell: (priceRow) => formatAmount(priceRow.unitPrice),
        },
        {
          id: "qty",
          header: t("item-market-analysis.qty"),
          align: "end",
          className: "tabular-nums",
          cell: (priceRow) => formatNumber(priceRow.quantity),
          total: (rows) => formatNumber(sumRows(rows, (priceRow) => priceRow.quantity)),
        },
        {
          id: "revenue",
          header: t("item-market-analysis.revenue"),
          align: "end",
          className: "tabular-nums",
          cell: (priceRow) => formatAmount(priceRow.revenue),
          total: (rows) => formatAmount(sumRows(rows, (priceRow) => priceRow.revenue)),
        },
        {
          id: "profit",
          header: t("item-market-analysis.profit"),
          align: "end",
          className: (priceRow) =>
            `font-medium tabular-nums ${priceRow.profit < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`,
          cell: (priceRow) => formatAmount(priceRow.profit),
          total: (rows) => formatAmount(sumRows(rows, (priceRow) => priceRow.profit)),
        },
        {
          id: "transactions",
          header: t("item-market-analysis.transactions"),
          align: "end",
          className: "tabular-nums",
          cell: (priceRow) => formatNumber(priceRow.transactionCount),
          total: (rows) => formatNumber(sumRows(rows, (priceRow) => priceRow.transactionCount)),
        },
      ]}
    />
  );
}
