import { ProductionTargetsRangeControl } from "./ProductionTargetsRangeControl";
import { ProductionTargetsHeroActions } from "./ProductionTargetsHeroActions";
import { type PeriodType } from "../factoryProductionTargetsModel";
// Extracted from ./FactoryProductionTargets.tsx
import { Target } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** The day picker's width and accessible name, spread as one prop. */
const referenceDateProps = (label: string) => ({ className: "w-[155px]", "aria-label": label });

export function FactoryProductionTargetsContent({
  busy,
  customRange,
  endProductionMutation,
  exportWeeklyMutation,
  finalized,
  period,
  periodType,
  referenceDate,
  rows,
  sendWhatsappMutation,
  setCustomRange,
  setDateRangeOpen,
  setDefaultsEditorOpen,
  setEditorOpen,
  setExcelRangeOpen,
  setPeriodType,
  setReferenceDate,
  tr,
}: Pick<
  ReturnType<typeof useFactoryProductionTargetsState>,
  | "busy"
  | "customRange"
  | "endProductionMutation"
  | "exportWeeklyMutation"
  | "finalized"
  | "period"
  | "periodType"
  | "referenceDate"
  | "rows"
  | "sendWhatsappMutation"
  | "setCustomRange"
  | "setDateRangeOpen"
  | "setDefaultsEditorOpen"
  | "setEditorOpen"
  | "setExcelRangeOpen"
  | "setPeriodType"
  | "setReferenceDate"
  | "tr"
>) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const renderCalendarDays = () => (
    <div className="space-y-1">
      <p className="pt-control-label">
        {periodType === "daily" ? tr("referenceDate") : t("factory-production.dateRange")}
      </p>
      {periodType === "daily" ? (
        <Input
          type="date"
          value={referenceDate}
          onChange={(event) => setReferenceDate(event.target.value)}
          {...referenceDateProps(tr("referenceDate"))}
          disabled={busy}
        />
      ) : (
        <ProductionTargetsRangeControl
          period={period}
          busy={busy}
          periodType={periodType}
          setCustomRange={setCustomRange}
          setDateRangeOpen={setDateRangeOpen}
          customRange={customRange}
        />
      )}
    </div>
  );
  return (
    <div className="pt-hero">
      <div className="pt-hero-intro">
        <div className="pt-hero-icon" aria-hidden="true">
          <Target className="h-8 w-8" />
        </div>
        <div>
          <h2>{tr("productionTargets")}</h2>
          <p className="pt-hero-description">{tr("productionSubtitle")}</p>
        </div>
      </div>
      <div className="pt-hero-controls">
        <div className="space-y-1">
          <p className="pt-control-label">{tr("period")}</p>
          <Select
            value={periodType}
            onValueChange={(value) => {
              setPeriodType(value as PeriodType);
              setCustomRange(null);
            }}
            disabled={busy}
          >
            <SelectTrigger className="w-[130px]" aria-label={tr("period")} data-testid="select-production-period-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">{tr("daily")}</SelectItem>
              <SelectItem value="weekly">{tr("weekly")}</SelectItem>
              <SelectItem value="monthly">{tr("monthly")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {renderCalendarDays()}

        <ProductionTargetsHeroActions
          periodType={periodType}
          setDefaultsEditorOpen={setDefaultsEditorOpen}
          rows={rows}
          busy={busy}
          tr={tr}
          exportWeeklyMutation={exportWeeklyMutation}
          setExcelRangeOpen={setExcelRangeOpen}
          setPeriodType={setPeriodType}
          setEditorOpen={setEditorOpen}
          finalized={finalized}
          sendWhatsappMutation={sendWhatsappMutation}
          endProductionMutation={endProductionMutation}
        />
      </div>
    </div>
  );
}
