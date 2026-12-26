import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { periodFor } from "../factoryProductionTargetsModel";
import { inclusiveDays, MAX_RANGE_DAYS } from "../productiontargets/ProductionTargetsDateRangeDialog";
import { Button } from "@/components/ui/button";
import { CalendarDays } from "lucide-react";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function ProductionTargetsRangeControl({
  period,
  busy,
  periodType,
  setCustomRange,
  setDateRangeOpen,
  customRange,
}: Pick<
  ReturnType<typeof useFactoryProductionTargetsState>,
  "busy" | "customRange" | "period" | "periodType" | "setCustomRange" | "setDateRangeOpen"
>) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <BrowseRangeNavigation
      from={period.start}
      to={period.end}
      active={!busy}
      unit={
        periodFor(periodType, period.start).start === period.start &&
        periodFor(periodType, period.start).end === period.end
          ? periodType === "weekly"
            ? "week"
            : "month"
          : "day"
      }
      scopeKey={`production-targets-report:${periodType}`}
      bounds={{ requireBoundedRange: true }}
      accept={(from, to) => inclusiveDays(from, to) <= MAX_RANGE_DAYS}
      onChange={(start, end) => setCustomRange({ start, end })}
    >
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          className="h-9 gap-2 tabular-nums"
          onClick={() => setDateRangeOpen(true)}
          disabled={busy}
          title={t("factory-production.chooseStartAndEnd")}
          data-testid="button-production-targets-date-range"
        >
          <CalendarDays className="h-4 w-4" />
          {period.start} — {period.end}
        </Button>
        {customRange && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setCustomRange(null)}
            disabled={busy}
            data-testid="button-reset-production-targets-date-range"
            title={
              periodType === "weekly"
                ? t("factory-production.restoreFullWeek")
                : t("factory-production.restoreFullMonth")
            }
          >
            {t("factory-production.reset")}
          </Button>
        )}
      </div>
    </BrowseRangeNavigation>
  );
}
