import type { FactoryDashboardKPIs } from "@/pages/dashboard/types";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Layers, Package, Scale, X } from "lucide-react";

import { useDashboard } from "../useDashboard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";

interface FactoryProductionPanelProps {
  dashboard: ReturnType<typeof useDashboard>;
}

export function FactoryProductionPanel({ dashboard }: FactoryProductionPanelProps) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const { balesExpanded, categoriesExpanded, factoryKPIs, isFactoryMode, setBalesExpanded, setCategoriesExpanded } =
    dashboard;

  if (!isFactoryMode) return null;

  return (
    <div className="space-y-3 sm:space-y-4">
      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
        {t("dashboard.productionToday")}
      </h3>
      <FactoryStockTiles
        factoryKPIs={factoryKPIs}
        setBalesExpanded={setBalesExpanded}
        setCategoriesExpanded={setCategoriesExpanded}
      />

      {/* Bales detail panel */}
      {balesExpanded && factoryKPIs && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Package className="h-4 w-4 text-muted-foreground" />
              {t("dashboard.balesPressedToday")}
            </h4>
            <Button
              aria-label={t("dashboard.close")}
              size="icon"
              variant="ghost"
              onClick={() => setBalesExpanded(false)}
              data-testid="button-close-bales"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          {factoryKPIs.balesDetail.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">{t("dashboard.noBalesPressedToday")}</p>
          ) : (
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {factoryKPIs.balesDetail.map((b) => (
                <div key={b.id} className="flex items-center justify-between text-xs py-1 border-b last:border-0">
                  <span className="text-muted-foreground font-mono">{b.baleCode}</span>
                  <span className="font-medium flex-1 mx-3 truncate">{b.productName || b.category || "—"}</span>
                  <span className="font-mono">
                    {tNode("dashboard.kg", { weightKg: parseFloat(b.weightKg).toFixed(1) })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Categories detail panel */}
      {categoriesExpanded && factoryKPIs && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Layers className="h-4 w-4 text-muted-foreground" />
              {t("dashboard.categoriesToday")}
            </h4>
            <Button
              aria-label={t("dashboard.close")}
              size="icon"
              variant="ghost"
              onClick={() => setCategoriesExpanded(false)}
              data-testid="button-close-categories"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          {factoryKPIs.categories.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">{t("dashboard.noCategoriesToday")}</p>
          ) : (
            <div className="space-y-1">
              {factoryKPIs.categories.map((cat) => (
                <div key={cat.name} className="flex items-center justify-between text-xs py-1 border-b last:border-0">
                  <span className="font-medium truncate flex-1 me-3">{cat.name}</span>
                  <span className="text-muted-foreground me-3">{tNode("dashboard.bales", { count: cat.count })}</span>
                  <span className="font-mono">{tNode("dashboard.kg2", { totalKg: cat.totalKg.toLocaleString() })}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function FactoryStockTiles({
  factoryKPIs,
  setBalesExpanded,
  setCategoriesExpanded,
}: {
  factoryKPIs: FactoryDashboardKPIs | undefined;
  setBalesExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setCategoriesExpanded: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <StatCard
        title={t("dashboard.openingStock")}
        value={factoryKPIs ? `${parseFloat(factoryKPIs.openingStockKg).toLocaleString()} kg` : "Loading..."}
        change={t("dashboard.rawStockAtStart")}
        changeType="positive"
        icon={Package}
        data-testid="kpi-opening-stock"
      />
      <StatCard
        title={t("dashboard.closingStock")}
        value={factoryKPIs ? `${parseFloat(factoryKPIs.closingStockKg).toLocaleString()} kg` : "Loading..."}
        change={t("dashboard.currentRemainingRawStock")}
        changeType={factoryKPIs && parseFloat(factoryKPIs.closingStockKg) > 0 ? "positive" : "negative"}
        icon={Scale}
        data-testid="kpi-closing-stock"
      />
      <StatCard
        title={t("dashboard.balesPressedToday")}
        value={factoryKPIs ? String(factoryKPIs.balesPressedToday) : "Loading..."}
        change={factoryKPIs ? `${parseFloat(factoryKPIs.totalBaleWeightToday).toLocaleString()} kg total` : ""}
        changeType="neutral"
        icon={Package}
        onClick={() => setBalesExpanded((v) => !v)}
        data-testid="kpi-bales-pressed"
      />
      <StatCard
        title={t("dashboard.categoriesToday")}
        value={factoryKPIs ? String(factoryKPIs.categories.length) : "Loading..."}
        change={factoryKPIs ? `${factoryKPIs.balesPressedToday} bales across categories` : ""}
        changeType="neutral"
        icon={Layers}
        onClick={() => setCategoriesExpanded((v) => !v)}
        data-testid="kpi-categories"
      />
    </div>
  );
}
