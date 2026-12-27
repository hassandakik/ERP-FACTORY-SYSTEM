// Extracted from ./useStockInSalesReportComparisonState.tsx
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatMoneyDisplay, formatNativeMoney } from "@/lib/moneyDisplay";
import { type ReactNode } from "react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatNumber, formatQuantity } from "@/lib/format";

export type MetricKey =
  | "stockInQty"
  | "stockInValue"
  | "stockInAvgRate"
  | "stockOutQty"
  | "totalSales"
  | "costOfSales"
  | "costProfit"
  | "avgProfitPerBale";

export function buildRenderValue(
  differenceClass: (
    value: number
  ) => "text-success-soft-foreground" | "text-destructive-soft-foreground" | "text-muted-foreground",
  formatMetric: (key: MetricKey, kind: "qty" | "money" | "rate", value: number) => string
) {
  return (key: MetricKey, kind: "qty" | "money" | "rate", value: number, difference = false): ReactNode => (
    <span className={`font-mono text-sm ${difference ? differenceClass(value) : ""}`}>
      {difference && value > 0 ? "+" : ""}
      {formatMetric(key, kind, value)}
    </span>
  );
}

export function createComparisonMetricFormatter(
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"],
  projection: ReturnType<typeof useUsdReportProjection>
) {
  return (key: MetricKey, kind: "qty" | "money" | "rate", value: number): string => {
    if (kind === "qty") return formatQuantity(value, 3);
    if (kind === "money") return value < 0 ? `-${formatAmount(Math.abs(value))}` : formatAmount(value);
    if (projection.currencyCode !== "USD") {
      const converted = projection.amount(value);
      if (converted !== null) {
        const label =
          projection.currencyCode === "CFA"
            ? `CFA ${formatNumber(Math.abs(converted))}`
            : formatMoneyDisplay(Math.abs(converted), { currency: projection.currencyCode });
        return `${value < 0 ? "-" : ""}${label}`;
      }
    }
    return `${value < 0 ? "-" : ""}${formatNativeMoney(Math.abs(value), "USD", key === "avgProfitPerBale" ? 2 : 6)}`;
  };
}
