import { formatNumber } from "@/lib/format";
// Extracted from ./FactoryStockQueryWorkspaceSection.tsx
import { ChartNoAxesColumnIncreasing } from "lucide-react";
import { useFactoryStockQueryWorkspaceState } from "./useFactoryStockQueryWorkspaceState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function FactoryStockQuerySalesTrendChart({
  maxTrend,
  trend,
}: Pick<ReturnType<typeof useFactoryStockQueryWorkspaceState>, "maxTrend" | "trend">) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="min-w-0">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <ChartNoAxesColumnIncreasing className="h-4 w-4" /> {t("factory-stock.recentSalesQuantityBy")}
      </h3>
      <div className="flex h-44 items-end gap-1 overflow-x-auto rounded-xl border px-3 pb-2 pt-4">
        {!trend.length ? (
          <p className="m-auto text-sm text-muted-foreground">{t("factory-stock.noFinalizedSalesIn2")}</p>
        ) : (
          trend.map(([day, qty]) => (
            <div
              key={day}
              className="flex min-w-9 flex-1 flex-col items-center justify-end gap-1"
              title={t("factory-stock.bales9", { day: String(day), qty: String(qty) })}
            >
              <span className="text-[10px] text-muted-foreground">{formatNumber(qty)}</span>
              <div
                className="w-full max-w-14 rounded-t bg-primary"
                style={{ height: `${Math.max(4, Math.round((qty / maxTrend) * 112))}px` }}
              />
              <span className="text-[10px] text-muted-foreground">{day.slice(5)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
