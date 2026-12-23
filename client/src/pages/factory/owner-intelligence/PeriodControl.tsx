import { CalendarRange } from "lucide-react";
import type { NamedPeriod } from "@shared/factoryIntelligence/calendar";
import type { IntelligenceReport } from "@shared/factoryIntelligence/report";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import type { PeriodFilterValue, PeriodPreset } from "@/lib/period-filter-types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import type { ReportPeriod } from "./useReport";

const PRESET_NAMES: Partial<Record<PeriodPreset, NamedPeriod>> = {
  today: "today",
  yesterday: "yesterday",
  this_week: "this_week",
  this_month: "this_month",
  last_1_month: "last_month",
  this_year: "this_year",
};
const NAME_PRESETS = Object.fromEntries(
  Object.entries(PRESET_NAMES).map(([preset, name]) => [name, preset])
) as Partial<Record<NamedPeriod, PeriodPreset>>;
const SHORTCUTS = ["today", "yesterday", "this_week", "this_month", "last_1_month", "this_year"] as const;

/** What the picker shows; a named period takes its dates from the server, which knows the factory's day. */
function filterValue(period: ReportPeriod, shown: IntelligenceReport["period"] | undefined): PeriodFilterValue {
  if ("all" in period) return { fromDate: "", toDate: "", preset: "all_time" };
  if ("name" in period)
    return { fromDate: shown?.from ?? "", toDate: shown?.to ?? "", preset: NAME_PRESETS[period.name] ?? "custom" };
  return { fromDate: period.from, toDate: period.to, preset: "custom" };
}

function periodOf({ fromDate, toDate, preset }: PeriodFilterValue): ReportPeriod {
  const name = PRESET_NAMES[preset];
  if (name) return { name };
  if (!fromDate && !toDate) return { all: true };
  return { from: fromDate || toDate, to: toDate || fromDate };
}

type Props = {
  period: ReportPeriod;
  shown: IntelligenceReport["period"] | undefined;
  scopeKey: string;
  onChange: (period: ReportPeriod) => void;
};

export function PeriodControl({ period, shown, scopeKey, onChange }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ReportPeriodFilter
        scopeKey={scopeKey}
        value={filterValue(period, shown)}
        shortcuts={SHORTCUTS}
        onChange={(value) => onChange(periodOf(value))}
        // A step or a jump is always two exact dates.
        onNavigate={({ fromDate, toDate }) => onChange({ from: fromDate || toDate, to: toDate || fromDate })}
        data-testid="intelligence-period"
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="sm" aria-label={t("factory.ownerIntelligence.morePeriods")}>
            <CalendarRange className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => onChange({ name: "last_week" })}>
            {t("factory.ownerIntelligence.lastWeek")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onChange({ name: "last_month" })}>
            {t("factory.ownerIntelligence.lastMonth")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onChange({ name: "last_year" })}>
            {t("factory.ownerIntelligence.lastYear")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
