// Extracted from ./ProductionBonusWeeklySheetProductionBonusMobileWorkers.tsx
import { BarChart3, CalendarDays, CalendarOff } from "lucide-react";
import { useProductionBonusWeeklySheetState } from "./ProductionBonusWeeklySheetLinkedDailyProgress";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function ProductionBonusWeeklySheetHeader({
  rangeLabel,
  t,
  totalWorkdays,
}: Pick<ReturnType<typeof useProductionBonusWeeklySheetState>, "rangeLabel" | "t" | "totalWorkdays">) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-3 py-4 sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-success-soft-border bg-success-soft text-success-soft-foreground shadow-sm">
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold tracking-tight">{t("sheetView")}</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {mt("factory-production.dailyOutputAndTargets")}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/70 px-3 py-2 font-medium tabular-nums">
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {rangeLabel}
        </span>
        <span className="rounded-lg border border-border/70 bg-background/70 px-3 py-2 tabular-nums">
          {mtNode("factory-production.workdays", { totalWorkdays })}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-warning-soft-border bg-warning-soft px-3 py-2 font-medium text-warning-soft-foreground">
          <CalendarOff className="h-3.5 w-3.5" aria-hidden="true" />
          {mt("factory-production.sundayExcluded")}
        </span>
      </div>
    </header>
  );
}
