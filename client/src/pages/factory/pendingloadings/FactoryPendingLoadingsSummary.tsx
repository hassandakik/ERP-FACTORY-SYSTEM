// Extracted from ./FactoryPendingLoadings.tsx
import { Package, Users, Truck, Weight } from "lucide-react";
import { formatKg } from "@/lib/formatNumber";
import type { PendingLoad } from "@/pages/factory/pendingloadings/FactoryPendingLoadingsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function FactoryPendingLoadingsSummary({
  loads,
  totalBales,
  totalKg,
  customerCount,
  isLoading,
}: {
  loads: PendingLoad[];
  totalBales: number;
  totalKg: number;
  customerCount: number;
  isLoading: boolean;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t("factory-loading.pendingLoadingsSummary")}>
      {[
        {
          label: t("factory-loading.pendingLoadings"),
          value: loads.length.toLocaleString(),
          icon: Truck,
          accent: "text-primary",
          surface: "bg-primary/10",
          border: "border-primary/20",
        },
        {
          label: t("factory-loading.totalBales"),
          value: totalBales.toLocaleString(),
          icon: Package,
          accent: "text-primary",
          surface: "bg-primary/10",
          border: "border-primary/20",
        },
        {
          label: t("factory-loading.totalWeight"),
          value: formatKg(totalKg),
          icon: Weight,
          accent: "text-primary",
          surface: "bg-primary/10",
          border: "border-primary/20",
        },
        {
          label: t("factory-loading.customers"),
          value: customerCount.toLocaleString(),
          icon: Users,
          accent: "text-primary",
          surface: "bg-primary/10",
          border: "border-primary/20",
        },
      ].map((metric) => (
        <div
          key={metric.label}
          className={"flex min-w-0 items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-sm " + metric.border}
        >
          <div className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-xl " + metric.surface}>
            <metric.icon className={"h-5 w-5 " + metric.accent} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xl font-bold tabular-nums tracking-tight text-foreground sm:text-2xl">
              {isLoading ? "—" : metric.value}
            </p>
            <p className="text-xs font-medium text-muted-foreground sm:text-sm">{metric.label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
