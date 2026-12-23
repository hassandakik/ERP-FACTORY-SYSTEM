import { useState } from "react";
import type { IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { NumberField } from "../NumberField";
import { OptionPicker } from "../OptionPicker";
import { DemandDaysSelect } from "../PlanningControls";
import { Fields, type SectionProps, SwitchField } from "./fields";

export function OwnerSection({ config, isOwner, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { alerts, ownerDashboard } = config;
  return (
    <>
      <Fields title={t("factory.ownerIntelligence.access")}>
        <SwitchField
          label={t("factory.ownerIntelligence.administratorsMayOpenThisDashboard")}
          hint={
            isOwner
              ? t("factory.ownerIntelligence.offOnlyOwnersCanOpenIt")
              : t("factory.ownerIntelligence.onlyAnOwnerCanTurnThisOn")
          }
          checked={ownerDashboard.allowAdmins}
          disabled={!isOwner && !ownerDashboard.allowAdmins}
          onChange={(allowAdmins) => onChange("ownerDashboard", { allowAdmins })}
        />
      </Fields>
      <Fields
        title={t("factory.ownerIntelligence.alertLimits")}
        hint={t("factory.ownerIntelligence.emptyMeansNoAlertOfThatKind")}
      >
        <NumberField
          label={t("factory.ownerIntelligence.wasteAbovePercent")}
          max={1000}
          value={alerts.wastePercent}
          onChange={(value) => onChange("alerts", { wastePercent: value ?? 0 })}
        />
        <NumberField
          label={t("factory.ownerIntelligence.rawMaterialBelow")}
          unit="KG"
          value={alerts.lowRawKg}
          onChange={(lowRawKg) => onChange("alerts", { lowRawKg })}
        />
        <NumberField
          label={t("factory.ownerIntelligence.laborPerKgAbove")}
          unit="USD"
          value={alerts.laborPerKg}
          onChange={(laborPerKg) => onChange("alerts", { laborPerKg })}
        />
      </Fields>
    </>
  );
}

export function TargetSection({ config, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { targets } = config;
  return (
    <Fields title={t("factory.ownerIntelligence.targets")}>
      <NumberField
        label={t("factory.ownerIntelligence.dailyProductionTarget")}
        unit="KG"
        value={targets.dailyKg}
        onChange={(dailyKg) => onChange("targets", { dailyKg })}
        hint={t("factory.ownerIntelligence.emptyUsesThePressingTargetAlreadySet")}
      />
      <NumberField
        whole
        label={t("factory.ownerIntelligence.historyForExpectedMix")}
        unit={t("factory.ownerIntelligence.days")}
        min={1}
        max={3650}
        value={targets.historyDays}
        onChange={(value) => onChange("targets", { historyDays: value ?? 60 })}
      />
      <NumberField
        label={t("factory.ownerIntelligence.onTargetFromPercent")}
        max={1000}
        value={targets.onTargetPercent}
        onChange={(value) => onChange("targets", { onTargetPercent: value ?? 100 })}
      />
      <NumberField
        label={t("factory.ownerIntelligence.nearTargetFromPercent")}
        max={1000}
        value={targets.nearTargetPercent}
        onChange={(value) => onChange("targets", { nearTargetPercent: value ?? 0 })}
      />
    </Fields>
  );
}

export function AgingSection({ config, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [text, setText] = useState(config.aging.bucketEnds.join(", "));
  const change = (next: string) => {
    setText(next);
    const ends = next
      .split(/[,\s]+/)
      .filter(Boolean)
      .map(Number);
    if (ends.length > 0 && ends.length <= 12 && ends.every((end) => Number.isInteger(end) && end > 0 && end <= 3650))
      onChange("aging", { bucketEnds: ends });
  };
  return (
    <Fields
      title={t("factory.ownerIntelligence.ageGroups")}
      hint={t("factory.ownerIntelligence.theLastDayOfEachGroupFrom")}
    >
      <Label className="space-y-1 text-sm sm:col-span-2">
        <span>{t("factory.ownerIntelligence.groupsEndAfterDays")}</span>
        <Input
          className="h-9"
          inputMode="numeric"
          value={text}
          onChange={(event) => change(event.target.value)}
          onBlur={() => setText(config.aging.bucketEnds.join(", "))}
          data-testid="input-bucket-ends"
        />
      </Label>
    </Fields>
  );
}

export function DeadStockSection({ config, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const field = (key: keyof IntelligenceConfig["deadStock"], label: string, unit: string, whole = true) => (
    <NumberField
      whole={whole}
      label={label}
      unit={unit}
      min={whole ? 1 : 0.1}
      max={3650}
      value={config.deadStock[key]}
      onChange={(value) => value !== null && onChange("deadStock", { [key]: value })}
    />
  );
  const [days, months] = [t("factory.ownerIntelligence.days"), t("factory.ownerIntelligence.months")];
  return (
    <Fields
      title={t("factory.ownerIntelligence.deadStockRules")}
      hint={t("factory.ownerIntelligence.movingBalesBetweenLocationsDoesNotCount")}
    >
      {field("noDemandDays", t("factory.ownerIntelligence.noDemandFor"), days)}
      {field("ageDays", t("factory.ownerIntelligence.olderThan"), days)}
      {field("demandDays", t("factory.ownerIntelligence.measureDemandOver"), days)}
      {field("minimumHistoryDays", t("factory.ownerIntelligence.leastHistoryNeeded"), days)}
      {field("coverageMonths", t("factory.ownerIntelligence.excessStockCovers"), months, false)}
      {field("slowCoverageMonths", t("factory.ownerIntelligence.slowMovingCovers"), months, false)}
      {field("fastCoverageMonths", t("factory.ownerIntelligence.fastMovingCoversUpTo"), months, false)}
      {field("lowSellThroughPercent", t("factory.ownerIntelligence.lowSellThroughBelow"), "%", false)}
      {field("decliningPercent", t("factory.ownerIntelligence.fallingDemandBy"), "%", false)}
    </Fields>
  );
}

export function PlanningSection({ config, choices, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { planning } = config;
  const days = t("factory.ownerIntelligence.days");
  return (
    <Fields title={t("factory.ownerIntelligence.planningDefaults")}>
      <div className="space-y-1">
        <Label className="text-sm">{t("factory.ownerIntelligence.destinationCompanies")}</Label>
        <OptionPicker
          multiple
          label={t("factory.ownerIntelligence.destinationCompanies")}
          placeholder={t("factory.ownerIntelligence.chooseCompanies")}
          options={choices.companies.map((company) => ({ value: String(company.id), label: company.name }))}
          selected={planning.destinationCompanyIds.map(String)}
          onChange={(ids) => onChange("planning", { destinationCompanyIds: ids.map(Number) })}
          className="h-9 w-full"
        />
      </div>
      <DemandDaysSelect value={planning.demandDays} onChange={(demandDays) => onChange("planning", { demandDays })} />
      <NumberField
        whole
        label={t("factory.ownerIntelligence.stockToCover")}
        unit={days}
        min={1}
        max={3650}
        value={planning.coverageDays}
        onChange={(value) => onChange("planning", { coverageDays: value ?? 1 })}
      />
      <NumberField
        whole
        label={t("factory.ownerIntelligence.safetyStock")}
        unit={days}
        max={3650}
        value={planning.safetyDays}
        onChange={(value) => onChange("planning", { safetyDays: value ?? 0 })}
      />
      <NumberField
        whole
        label={t("factory.ownerIntelligence.leadTime")}
        unit={days}
        max={3650}
        value={planning.leadTimeDays}
        onChange={(value) => onChange("planning", { leadTimeDays: value ?? 0 })}
      />
      <NumberField
        label={t("factory.ownerIntelligence.dailyCapacity")}
        unit="KG"
        value={planning.capacityKgPerDay}
        onChange={(capacityKgPerDay) => onChange("planning", { capacityKgPerDay })}
        hint={t("factory.ownerIntelligence.emptyUsesTheRecentAverageOutput")}
      />
    </Fields>
  );
}

export function ReconciliationSection({ config, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { reconciliation } = config;
  return (
    <Fields
      title={t("factory.ownerIntelligence.tolerances")}
      hint={t("factory.ownerIntelligence.aDifferenceUpToThisSizeCounts")}
    >
      <NumberField
        label={t("factory.ownerIntelligence.weight")}
        unit="KG"
        value={reconciliation.kgTolerance}
        onChange={(value) => onChange("reconciliation", { kgTolerance: value ?? 0 })}
      />
      <NumberField
        label={t("factory.ownerIntelligence.bales")}
        value={reconciliation.balesTolerance}
        onChange={(value) => onChange("reconciliation", { balesTolerance: value ?? 0 })}
      />
      <NumberField
        label={t("factory.ownerIntelligence.value")}
        unit="USD"
        value={reconciliation.valueTolerance}
        onChange={(value) => onChange("reconciliation", { valueTolerance: value ?? 0 })}
      />
    </Fields>
  );
}
