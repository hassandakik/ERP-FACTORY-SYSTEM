import { ProductionTargetsRangeControl } from "./ProductionTargetsRangeControl";
import { ProductionTargetsHeroActions } from "./ProductionTargetsHeroActions";
import { type PeriodType } from "../factoryProductionTargetsModel";
// Extracted from ./FactoryProductionTargets.tsx
import { Target } from "lucide-react";
import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** The day picker's width and accessible name, spread as one prop. */
const referenceDateProps = (label: string) => ({
  className: "w-40 max-sm:h-11 dark:[color-scheme:dark]",
  "aria-label": label,
});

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
      <p className="text-xs font-medium text-muted-foreground">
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
    <Card className="min-w-0 space-y-4 rounded-xl p-4 sm:p-5">
      <TargetsHeading tr={tr} />
      <div className="flex min-w-0 flex-wrap items-end gap-2 max-sm:[&>button]:min-h-11 max-sm:[&>button]:grow">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{tr("period")}</p>
          <Select
            value={periodType}
            onValueChange={(value) => {
              setPeriodType(value as PeriodType);
              setCustomRange(null);
            }}
            disabled={busy}
          >
            <SelectTrigger
              className="w-32 max-sm:min-h-11"
              aria-label={tr("period")}
              data-testid="select-production-period-type"
            >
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
    </Card>
  );
}

function TargetsHeading({ tr }: Pick<ReturnType<typeof useFactoryProductionTargetsState>, "tr">) {
  return (
    <div className="min-w-0">
      <SectionHeading>
        <Target aria-hidden="true" />
        {tr("productionTargets")}
      </SectionHeading>
      <p className="mt-1 text-sm text-muted-foreground">{tr("productionSubtitle")}</p>
    </div>
  );
}
