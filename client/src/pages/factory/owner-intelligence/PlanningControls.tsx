import type { PlanningReport } from "@shared/factoryIntelligence/report";
import type { PlanningScenario } from "@shared/factoryIntelligence/requests";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { NumberField } from "./NumberField";
import { OptionPicker } from "./OptionPicker";
import { ScenarioBar } from "./ScenarioBar";

const DEMAND_DAYS = [7, 30, 60, 90, 180, 365] as const;

export function DemandDaysSelect({
  value,
  onChange,
}: {
  value: PlanningScenario["demandDays"];
  onChange: (days: PlanningScenario["demandDays"]) => void;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <div className="space-y-1">
      <Label className="text-sm">{t("factory.ownerIntelligence.salesHistory")}</Label>
      <Select value={String(value)} onValueChange={(next) => onChange(Number(next) as PlanningScenario["demandDays"])}>
        <SelectTrigger className="h-9" aria-label={t("factory.ownerIntelligence.salesHistory")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {DEMAND_DAYS.map((days) => (
            <SelectItem key={days} value={String(days)}>
              {t("factory.ownerIntelligence.lastCountDays", { count: days })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

type Props = {
  report: PlanningReport;
  draft: PlanningScenario;
  changed: boolean;
  busy?: boolean;
  onDraft: (draft: PlanningScenario) => void;
  onApply: (draft: PlanningScenario) => void;
  onReset: () => void;
};

function PlanActions({ draft, changed, onDraft, onApply }: Pick<Props, "draft" | "changed" | "onDraft" | "onApply">) {
  const { t } = useModuleTranslation(factoryCatalog);
  const overrides = Object.keys(draft.overrides).length;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        disabled={!changed}
        onClick={() => onApply(draft)}
        data-testid="button-apply-plan"
      >
        {t("factory.ownerIntelligence.calculateThePlan")}
      </Button>
      {overrides > 0 && (
        <>
          <span className="text-sm text-muted-foreground">
            {t("factory.ownerIntelligence.countManualQuantities", { count: overrides })}
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => onDraft({ ...draft, overrides: {} })}>
            {t("factory.ownerIntelligence.clearManualQuantities")}
          </Button>
        </>
      )}
    </div>
  );
}

/** Planning choices are tried here first; the plan is calculated again when they are applied. */
export function PlanningControls({ report, draft, changed, onDraft, onApply, onReset }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const set = (change: Partial<PlanningScenario>) => onDraft({ ...draft, ...change });
  return (
    <SectionCard
      title={t("factory.ownerIntelligence.planningChoices")}
      description={t("factory.ownerIntelligence.forThisPlanOnlyNothingIsOrdered")}
      className="print:hidden"
      contentClassName="space-y-4"
      data-testid="planning-controls"
    >
      <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1">
          <Label className="text-sm">{t("factory.ownerIntelligence.destinationCompanies")}</Label>
          <OptionPicker
            multiple
            label={t("factory.ownerIntelligence.destinationCompanies")}
            placeholder={t("factory.ownerIntelligence.chooseCompanies")}
            options={report.destinations.map((company) => ({ value: String(company.id), label: company.name }))}
            selected={draft.companyIds.map(String)}
            onChange={(ids) => set({ companyIds: ids.map(Number) })}
            className="h-9 w-full"
            data-testid="picker-destinations"
          />
          {report.destinations.length === 0 && (
            <p className="text-xs text-muted-foreground">
              {t("factory.ownerIntelligence.youHaveNoAccessToAnotherCompany")}
            </p>
          )}
        </div>
        <DemandDaysSelect value={draft.demandDays} onChange={(demandDays) => set({ demandDays })} />
        <NumberField
          whole
          label={t("factory.ownerIntelligence.stockToCover")}
          unit={t("factory.ownerIntelligence.days")}
          min={1}
          max={3650}
          value={draft.coverageDays}
          onChange={(value) => set({ coverageDays: value ?? 1 })}
        />
        <NumberField
          whole
          label={t("factory.ownerIntelligence.safetyStock")}
          unit={t("factory.ownerIntelligence.days")}
          max={3650}
          value={draft.safetyDays}
          onChange={(value) => set({ safetyDays: value ?? 0 })}
        />
        <NumberField
          whole
          label={t("factory.ownerIntelligence.leadTime")}
          unit={t("factory.ownerIntelligence.days")}
          max={3650}
          value={draft.leadTimeDays}
          onChange={(value) => set({ leadTimeDays: value ?? 0 })}
        />
        <NumberField
          label={t("factory.ownerIntelligence.dailyCapacity")}
          unit="KG"
          value={draft.capacityKgPerDay}
          onChange={(capacityKgPerDay) => set({ capacityKgPerDay })}
          hint={t("factory.ownerIntelligence.emptyUsesTheRecentAverageOutput")}
        />
      </div>
      <PlanActions draft={draft} changed={changed} onDraft={onDraft} onApply={onApply} />
      <ScenarioBar<PlanningScenario> feature="production-planning" current={draft} onLoad={onApply} onReset={onReset} />
    </SectionCard>
  );
}
