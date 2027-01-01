import { PeriodDateNavigation } from "@/components/ui/date-navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarDays } from "lucide-react";
import type { Preset } from "../types";
import { labelled } from "../../shared/factoryA11yProps";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

interface ProductionDateReport {
  companyId: number | undefined;
  navigationActive: boolean;
  from: string;
  to: string;
  preset: Preset;
  setPreset: (preset: Preset) => void;
  presets: { key: Preset; label: string }[];
  customFrom: string;
  customTo: string;
  setCustomFrom: (date: string) => void;
  setCustomTo: (date: string) => void;
}

export function ProductionDateControls({ report }: { report: ProductionDateReport }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { preset, setPreset, presets, setCustomFrom, setCustomTo } = report;
  return (
    <PeriodDateNavigation
      scopeKey={`factory-production:${report.companyId}`}
      active={report.navigationActive}
      primary
      unit="day"
      jumpMode="day"
      previousTestId="button-date-prev"
      nextTestId="button-date-next"
      value={{ fromDate: report.from, toDate: report.to, preset: preset === "alltime" ? "all_time" : "custom" }}
      onChange={(value) => {
        setCustomFrom(value.fromDate);
        setCustomTo(value.toDate);
        setPreset("custom");
      }}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
          <SelectTrigger
            className="w-40 font-semibold max-sm:w-32"
            aria-label={t("factory-production.reportPeriod")}
            data-testid="select-preset"
          >
            <CalendarDays className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {presets.map((p) => (
              <SelectItem key={p.key} value={p.key} data-testid={`option-preset-${p.key}`}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {preset === "custom" && <CustomDateRange report={report} />}
      </div>
    </PeriodDateNavigation>
  );
}

/** The two date boxes shown when the report period is a custom range. */
function CustomDateRange({ report }: { report: ProductionDateReport }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const inputClass =
    "border min-h-9 rounded-lg bg-card px-2 text-sm text-foreground max-sm:min-h-11 max-sm:text-base dark:[color-scheme:dark]";
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <input
        type="date"
        value={report.customFrom}
        onChange={(e) => report.setCustomFrom(e.target.value)}
        className={inputClass}
        {...labelled(t("factory-production.from"), "input-custom-from")}
      />
      <span className="text-muted-foreground text-sm">{t("factory-production.to2")}</span>
      <input
        type="date"
        value={report.customTo}
        onChange={(e) => report.setCustomTo(e.target.value)}
        className={inputClass}
        {...labelled(t("factory-production.to3"), "input-custom-to")}
      />
    </div>
  );
}
