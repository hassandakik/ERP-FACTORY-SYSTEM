// Extracted from ./DashboardFinancePanel.tsx
import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import { useCompany } from "@/contexts/CompanyContext";
import { cn } from "@/lib/utils";
import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import { useDashboardFinancePanelState } from "./useDashboardFinancePanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog, DashboardMessage } from "@/i18n/catalog/dashboard";

export function DashboardFinancePanelContent({
  formatAmount,
  isFactoryMode,
  profitData,
}: Pick<ReturnType<typeof useDashboardFinancePanelState>, "formatAmount" | "isFactoryMode" | "profitData">) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { selectedCompany } = useCompany();
  const reportsBalanceSheetPosition = showsErpPositionComparison(selectedCompany);
  const renderAssets = () => (
    <div className="space-y-1.5 text-sm">
      <div className="flex justify-between gap-2">
        <span className="text-muted-foreground">{t("dashboard.assetsLabel")}</span>
        <span className="font-mono text-chart-2">{formatAmount(profitData?.forUsTotal ?? 0)}</span>
      </div>
      <div className="flex justify-between gap-2">
        <span className="text-muted-foreground">{t("dashboard.liabilitiesLabel")}</span>
        <span className="font-mono text-destructive">{formatAmount(profitData?.onUsTotal ?? 0)}</span>
      </div>
      {!isFactoryMode && !reportsBalanceSheetPosition && (
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">{t("dashboard.expenses")}</span>
          <span className="font-mono text-warning-soft-foreground">{formatAmount(profitData?.expensesTotal ?? 0)}</span>
        </div>
      )}
      <div className="border-t pt-3 mt-2 flex justify-between items-baseline">
        <span className="font-semibold">=</span>
        <span
          className={cn(
            "text-2xl font-bold font-mono",
            (profitData?.netPosition ?? 0) >= 0 ? "text-chart-2" : "text-destructive"
          )}
        >
          {formatAmount(profitData?.netPosition ?? 0)}
        </span>
      </div>
    </div>
  );
  return (
    <div className={cn("grid gap-3", isFactoryMode ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2")}>
      {/* What We Have */}
      <div className="rounded-md bg-chart-2/5 border border-chart-2/20 p-4">
        <WhatWeSection />
        <div className="space-y-1.5 text-sm">
          {(profitData?.forUs?.breakdown ?? []).map((item, idx) => (
            <div key={idx} className="flex justify-between gap-2">
              <span className="text-muted-foreground truncate">{item.name}</span>
              <span className="font-mono shrink-0">{formatAmount(item.value)}</span>
            </div>
          ))}
          <div className="border-t border-chart-2/20 pt-2 mt-2 flex justify-between font-semibold">
            <span>{t("dashboard.totalAssets")}</span>
            <span className="font-mono text-chart-2">{formatAmount(profitData?.forUsTotal ?? 0)}</span>
          </div>
        </div>
      </div>

      {/* What We Owe */}
      <div className="rounded-md bg-destructive/5 border border-destructive/20 p-4">
        <h4 className="text-sm font-semibold text-destructive mb-3 flex items-center gap-2">
          <ArrowUpRight className="h-3.5 w-3.5" />
          {t("dashboard.whatWeOwe")}
        </h4>
        <div className="space-y-1.5 text-sm">
          {(profitData?.onUs?.breakdown ?? []).map((item, idx) => (
            <div key={idx} className="flex justify-between gap-2">
              <span className="text-muted-foreground truncate">{item.name}</span>
              <span className="font-mono shrink-0 text-destructive">{formatAmount(item.value)}</span>
            </div>
          ))}
          <div className="border-t border-destructive/20 pt-2 mt-2 flex justify-between font-semibold">
            <span>{t("dashboard.totalLiabilities")}</span>
            <span className="font-mono text-destructive">{formatAmount(profitData?.onUsTotal ?? 0)}</span>
          </div>
        </div>
      </div>

      {/* What We Spent — ERP only */}
      {isFactoryModeSelected(isFactoryMode, profitData, formatAmount)}
      {/* Net Position result */}
      <div
        className={cn(
          "rounded-md p-4 flex flex-col justify-between",
          (profitData?.netPosition ?? 0) >= 0
            ? "bg-chart-2/10 border border-chart-2/30"
            : "bg-destructive/10 border border-destructive/30"
        )}
      >
        <h4 className="text-sm font-semibold mb-3">{t("dashboard.netPosition")}</h4>
        {renderAssets()}
        {profitData?.netPositionLabel && (
          <p
            className={cn(
              "text-xs font-medium mt-3 text-center py-1 rounded-xs",
              (profitData.netPosition ?? 0) >= 0 ? "bg-chart-2/20 text-chart-2" : "bg-destructive/20 text-destructive"
            )}
          >
            {profitData.netPositionLabel}
          </p>
        )}
      </div>
    </div>
  );
}

function WhatWeSection() {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <h4 className="text-sm font-semibold text-chart-2 mb-3 flex items-center gap-2">
      <ArrowDownLeft className="h-3.5 w-3.5" />
      {t("dashboard.whatWe")}
    </h4>
  );
}

function isFactoryModeSelected(
  isFactoryMode: boolean,
  profitData: import("../types").ProfitData | undefined,
  formatAmount: (
    amount: number | string | null | undefined,
    currency?: import("../../../contexts/CurrencyContextValueProvider").Currency
  ) => string
) {
  return (
    !isFactoryMode && (
      <div className="rounded-md bg-warning-soft border border-warning-soft-border p-4">
        <h4 className="text-sm font-semibold text-warning-soft-foreground mb-3 flex items-center gap-2">
          <Wallet className="h-3.5 w-3.5" />
          <DashboardMessage k="dashboard.whatWeSpent" />
        </h4>
        <div className="space-y-1.5 text-sm">
          {(profitData?.expenses?.breakdown ?? []).map((item, idx) => (
            <div key={idx} className="flex justify-between gap-2">
              <span className="text-muted-foreground truncate">{item.name}</span>
              <span className="font-mono shrink-0 text-warning-soft-foreground">{formatAmount(item.value)}</span>
            </div>
          ))}
          <div className="border-t border-warning-soft-border pt-2 mt-2 flex justify-between font-semibold">
            <span>
              <DashboardMessage k="dashboard.totalExpenses" />
            </span>
            <span className="font-mono text-warning-soft-foreground">
              {formatAmount(profitData?.expensesTotal ?? 0)}
            </span>
          </div>
        </div>
      </div>
    )
  );
}
