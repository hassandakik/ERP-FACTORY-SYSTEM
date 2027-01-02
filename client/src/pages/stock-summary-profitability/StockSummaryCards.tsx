import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Package,
  PackageCheck,
  Percent,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { StockFlow, StockSummaryProfitabilityReport } from "@shared/stockSummaryProfitability";
import { StatCard } from "@/components/StatCard";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { stockSummaryProfitabilityCatalog } from "@/i18n/catalog/stock-summary-profitability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { isNegative, moneyText, percentText, quantityText } from "./stockSummaryColumns";

const FLOWS = [
  { key: "opening", icon: Package, tone: "default" },
  { key: "inwards", icon: ArrowDownToLine, tone: "info" },
  { key: "outwards", icon: ArrowUpFromLine, tone: "warning" },
  { key: "closing", icon: PackageCheck, tone: "primary" },
] as const;

const TRENDS = {
  loss: { icon: TrendingDown, tone: "destructive", valueTone: "destructive" },
  profit: { icon: TrendingUp, tone: "success", valueTone: "default" },
} as const;

export function StockSummaryCards({ report, loading }: { report?: StockSummaryProfitabilityReport; loading: boolean }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  // A phone card has no room for both an icon and a whole amount on one line.
  const phone = useErpPhoneLayout();
  const currency = report?.currency ?? "USD";
  const value = (flow: StockFlow | undefined) => (flow ? moneyText(flow.value, currency) : "—");
  const sales = report?.totals.sales;
  const trend = isNegative(sales?.grossProfit ?? null) ? TRENDS.loss : TRENDS.profit;
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3" aria-busy={loading}>
      {FLOWS.map(({ key, icon, tone }) => (
        <StatCard
          key={key}
          compact
          filled
          tone={tone}
          title={t(`stock-summary-profitability.${key}`)}
          value={value(report?.totals[key])}
          hint={report && <bdi dir="ltr">{quantityText(report.totals[key].quantities)}</bdi>}
          icon={phone ? undefined : icon}
          loading={loading}
          data-testid={`card-stock-summary-${key}`}
        />
      ))}
      <StatCard
        compact
        filled
        title={t("stock-summary-profitability.grossProfit")}
        value={moneyText(sales?.grossProfit ?? null, currency)}
        hint={
          sales && (
            <>
              {t("stock-summary-profitability.netSales")}: <bdi dir="ltr">{moneyText(sales.netSales, currency)}</bdi>
            </>
          )
        }
        icon={phone ? undefined : trend.icon}
        tone={trend.tone}
        valueTone={trend.valueTone}
        loading={loading}
        data-testid="card-stock-summary-profit"
      />
      <StatCard
        compact
        filled
        title={t("stock-summary-profitability.margin")}
        value={percentText(sales?.marginPercent ?? null)}
        icon={phone ? undefined : Percent}
        tone={trend === TRENDS.loss ? "destructive" : "chart-4"}
        valueTone={trend.valueTone}
        loading={loading}
        data-testid="card-stock-summary-margin"
      />
    </div>
  );
}
