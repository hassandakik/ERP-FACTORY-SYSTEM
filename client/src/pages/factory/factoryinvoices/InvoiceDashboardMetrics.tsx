import { formatQuantity } from "@/lib/format";
import { BadgeCheck, Boxes, FileCheck2, FileText, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import type { CustomerOrder } from "./types";
import { cn } from "@/lib/utils";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

const num = (value: string | number | null | undefined) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

function Card({
  label,
  value,
  caption,
  totalValue,
  icon,
  tone,
}: {
  label: string;
  value: string;
  caption: string;
  totalValue?: string;
  icon: ReactNode;
  tone: "blue" | "green" | "amber" | "violet" | "cyan";
}) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const styles = {
    blue: [
      "border-blue-500/30 dark:bg-[hsl(var(--factory-hue)_63%_17%)] ",
      "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    ],
    green: ["border-success-soft-border", "bg-success-soft text-success-soft-foreground"],
    amber: ["border-warning-soft-border", "bg-warning-soft text-warning-soft-foreground"],
    violet: [
      "border-violet-500/30 dark:bg-[hsl(var(--factory-hue)_42%_18%)] ",
      "bg-violet-500/15 text-violet-700 dark:text-violet-300",
    ],
    cyan: [
      "border-cyan-500/30 dark:bg-[hsl(var(--factory-hue)_59%_17%)] ",
      "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
    ],
  } as const;
  const [border, iconClass] = styles[tone];
  return (
    <div className={cn("min-w-0 rounded-xl border bg-card px-3.5 py-3 shadow-sm", border)}>
      <div className="flex items-center gap-2.5">
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", iconClass)}>{icon}</div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
          <p className="truncate text-2xl font-bold tracking-tight tabular-nums text-foreground" title={value}>
            {value}
          </p>
        </div>
      </div>
      <p className="mt-2 truncate text-[11px] text-muted-foreground" title={caption}>
        {caption}
      </p>
      {totalValue && (
        <p
          className="mt-1 truncate text-[11px] font-semibold tabular-nums text-foreground"
          title={t("factory-sales.totalValue2", { totalValue: String(totalValue) })}
        >
          {tNode("factory-sales.totalValue2", { totalValue })}
        </p>
      )}
    </div>
  );
}

const sumOrderValues = (orders: CustomerOrder[]) => orders.reduce((sum, order) => sum + num(order.grandTotal), 0);

function caption(orders: CustomerOrder[]) {
  const bales = orders.reduce((total, order) => total + num(order.totalQtyBales), 0);
  const kg = orders.reduce((total, order) => total + num(order.totalWeightKg), 0);
  return factorySalesText("factory-sales.balesKg", { bales: formatQuantity(bales, 1), kg: formatQuantity(kg, 1) });
}

/** All dashboard amounts are derived from the same invoice rows already in view. */
export function InvoiceDashboardMetrics({
  orders,
  hideTotalsUsd,
}: {
  orders: CustomerOrder[];
  hideTotalsUsd: boolean;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const projection = useUsdReportProjection();
  const formatOrderValue = (rows: CustomerOrder[]) => formatProjectedUsd(projection, sumOrderValues(rows), 2);
  const loading = orders.filter((order) => order.status === "LOADING");
  const verified = orders.filter((order) => order.status === "VERIFIED" || order.status === "PENDING_VERIFICATION");
  const finalized = orders.filter((order) => order.status === "FINALIZED");
  // Financial amounts follow the same visible order set and respect the USD visibility toggle.
  const displayValue = (statusOrders: CustomerOrder[]) => (hideTotalsUsd ? undefined : formatOrderValue(statusOrders));

  return (
    <section
      className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 2xl:grid-cols-5"
      aria-label={t("factory-sales.invoiceSummaryMetrics")}
    >
      <Card
        label={t("factory-sales.totalOrders")}
        value={formatQuantity(orders.length, 1)}
        caption={caption(orders)}
        totalValue={displayValue(orders)}
        icon={<FileText className="h-5 w-5" />}
        tone="blue"
      />
      <Card
        label={t("factory-sales.verified")}
        value={formatQuantity(verified.length, 1)}
        caption={caption(verified)}
        totalValue={displayValue(verified)}
        icon={<BadgeCheck className="h-5 w-5" />}
        tone="green"
      />
      <Card
        label={t("factory-sales.loading2")}
        value={formatQuantity(loading.length, 1)}
        caption={caption(loading)}
        totalValue={displayValue(loading)}
        icon={<Boxes className="h-5 w-5" />}
        tone="amber"
      />
      <Card
        label={t("factory-sales.finalized")}
        value={formatQuantity(finalized.length, 1)}
        caption={caption(finalized)}
        totalValue={displayValue(finalized)}
        icon={<FileCheck2 className="h-5 w-5" />}
        tone="violet"
      />
      {!hideTotalsUsd && (
        <Card
          label={t("factory-sales.totalValue3")}
          value={formatOrderValue(orders)}
          caption={t("factory-sales.visibleOrders", { currencyCode: String(projection.currencyCode) })}
          icon={<Wallet className="h-5 w-5" />}
          tone="cyan"
        />
      )}
    </section>
  );
}
