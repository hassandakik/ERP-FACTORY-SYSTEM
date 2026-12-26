import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Preset } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, type FactoryProductionMessageKey } from "@/i18n/catalog/factory-production";

const PRESET_OPTIONS: [Preset, FactoryProductionMessageKey][] = [
  ["today-yesterday", "factory-production.todayVsYesterday"],
  ["month", "factory-production.thisMonthVsLast"],
  ["year", "factory-production.thisYearVsLast"],
  ["custom", "factory-production.custom"],
];

/** Preserves the same four date presets, with mobile-friendly selection. */
export function ComparisonPresetPicker({ preset, onChange }: { preset: Preset; onChange: (preset: Preset) => void }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <>
      <div
        className="hidden flex-wrap items-center gap-2 xl:flex"
        role="group"
        aria-label={t("factory-production.comparisonPeriod")}
      >
        {PRESET_OPTIONS.map(([value, label]) => (
          <Button
            key={value}
            variant={preset === value ? "default" : "outline"}
            size="sm"
            className={cn(
              "h-10 rounded-xl px-3 text-xs font-semibold transition-all",
              preset === value
                ? "border border-blue-500 bg-blue-600 text-white shadow-md shadow-blue-600/20 hover:bg-blue-500"
                : "border-border/70 bg-background/50 text-foreground/80 hover:border-blue-500/40 hover:bg-blue-500/10"
            )}
            onClick={() => onChange(value)}
            aria-pressed={preset === value}
            data-testid={"button-comparison-period-" + value}
          >
            {value === "custom" && <CalendarDays className="me-1.5 h-4 w-4" />}
            {t(label)}
          </Button>
        ))}
      </div>
      <Select value={preset} onValueChange={(value) => onChange(value as Preset)}>
        <SelectTrigger
          className="col-span-2 h-10 w-full rounded-xl border-blue-500/25 bg-background/60 sm:w-60 xl:hidden"
          aria-label={t("factory-production.comparisonPeriod")}
          data-testid="select-comparison-preset"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PRESET_OPTIONS.map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {t(label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
