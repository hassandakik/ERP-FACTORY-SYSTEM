import type { ReactNode } from "react";
import { CircleDollarSign, FileText, Package, TrendingDown, TrendingUp } from "lucide-react";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { StatCard } from "@/components/StatCard";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { spCatalog } from "@/i18n/catalog/sp";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { monthLabel } from "./golden-coast/shared";
import type { SpProfitReport, useSpReportsState } from "./useSpReportsState";

/** A money figure with its minus in front. */
function useSignedUsd() {
  const format = useDisplayUsdFormatter();
  return (value: number) => `${value < 0 ? "-" : ""}${format(Math.abs(value))}`;
}

export function ProfitFigures({ profit }: { profit: SpProfitReport }) {
  const { t } = useModuleTranslation(spCatalog);
  const usd = useSignedUsd();
  const revenue = profit.totalRevenue ?? 0;
  const net = profit.netProfit ?? 0;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="sp-profit-figures">
      <StatCard filled icon={CircleDollarSign} title={t("sp.totalRevenue")} value={usd(revenue)} />
      <StatCard
        filled
        tone="warning"
        icon={Package}
        title={t("sp.costOfGoods")}
        value={usd(profit.totalCogs ?? 0)}
        hint={t("sp.baseAndLanded")}
      />
      <StatCard
        filled
        tone="destructive"
        icon={FileText}
        title={t("sp.sharedCharges")}
        value={usd(profit.totalSharedCharges ?? 0)}
      />
      <StatCard
        filled
        tone={net < 0 ? "destructive" : "success"}
        icon={net < 0 ? TrendingDown : TrendingUp}
        title={t("sp.netProfit")}
        value={usd(net)}
        hint={
          revenue > 0
            ? t("sp.ofRevenue", { percent: formatPercent((net / revenue) * 100, { maximumFractionDigits: 1 }) })
            : undefined
        }
      />
    </div>
  );
}

export function ProfitLossList({ profit, action }: { profit: SpProfitReport; action: ReactNode }) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  const usd = useSignedUsd();
  const net = profit.netProfit ?? 0;
  const rows = [
    { label: t("sp.totalRevenue"), value: profit.totalRevenue ?? 0 },
    { label: t("sp.cogsBaseLanded"), value: -(profit.totalCogs ?? 0) },
    { label: t("sp.grossProfit"), value: profit.grossProfit ?? 0, className: "font-semibold" },
    { label: t("sp.sharedCharges"), value: -(profit.totalSharedCharges ?? 0) },
    {
      label: t("sp.netProfit"),
      value: net,
      className: cn(
        "text-base font-semibold",
        net < 0
          ? "bg-destructive-soft text-destructive-soft-foreground"
          : "bg-success-soft text-success-soft-foreground"
      ),
    },
  ];
  return (
    <section className={SURFACE_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="text-sm font-semibold">{t("sp.profitLossSummary")}</h2>
          <p className="text-xs text-muted-foreground">{tNode("sp.salesInPeriod", { saleCount: profit.saleCount })}</p>
        </div>
        {action}
      </div>
      {rows.map((row, i) => (
        <div
          key={i}
          className={cn("flex items-center justify-between gap-3 border-t px-4 py-3 text-sm", row.className)}
          data-testid={`row-sp-pl-${i}`}
        >
          <span>{row.label}</span>
          <span className="tabular-nums">{usd(row.value || 0)}</span>
        </div>
      ))}
    </section>
  );
}

export function FinalizedProfitSplits({
  splits,
  loading,
}: Pick<ReturnType<typeof useSpReportsState>, "splits"> & { loading: boolean }) {
  const { t } = useModuleTranslation(spCatalog);
  const usd = useSignedUsd();
  if (loading || splits.length === 0) return null;
  return (
    <section className={cn(SURFACE_CLASS, BLUE_HEAD_CLASS)}>
      <div className="p-4">
        <h2 className="text-sm font-semibold">{t("sp.finalizedSplits")}</h2>
        <p className="text-xs text-muted-foreground">{t("sp.earlierMonths")}</p>
      </div>
      <DataTable
        rows={splits}
        rowKey={(split) => split.id}
        rowProps={(split) => ({ "data-testid": `row-sp-split-${split.id}` })}
        columns={[
          {
            id: "month",
            header: t("sp.monthColumn"),
            className: "font-semibold",
            cell: (split) => monthLabel(split.periodMonth ?? ""),
          },
          {
            id: "net",
            header: t("sp.netProfit"),
            numeric: true,
            cell: (split) => usd(Number(split.ourShare ?? 0) + Number(split.supplierShare ?? 0)),
          },
          {
            id: "our",
            header: t("sp.ourShareColumn"),
            numeric: true,
            cell: (split) => usd(Number(split.ourShare ?? 0)),
          },
          {
            id: "supplier",
            header: t("sp.supplierShareColumn"),
            numeric: true,
            cell: (split) => usd(Number(split.supplierShare ?? 0)),
          },
          {
            id: "status",
            header: t("sp.splitStatus"),
            cell: () => <Badge variant="success">{t("sp.finalized")}</Badge>,
          },
        ]}
      />
    </section>
  );
}
