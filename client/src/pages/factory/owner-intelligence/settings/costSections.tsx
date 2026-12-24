import type { ExpenseAssumptions, IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { Label } from "@/components/ui/label";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { NumberField } from "../NumberField";
import { OptionPicker } from "../OptionPicker";
import { type PriceBasis, useBasisLabels } from "../PriceBasisSelect";
import { ExpenseRules } from "./ExpenseRules";
import { ChoiceField } from "../ChoiceField";
import { Fields, type SectionProps, SwitchField } from "./fields";

export function PricingSection({ config, choices, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const labels = useBasisLabels();
  const { pricing } = config;
  return (
    <Fields
      title={t("factory.ownerIntelligence.sellingPrices")}
      hint={t("factory.ownerIntelligence.whichExistingPriceValuesTheOutputPrices")}
    >
      <ChoiceField<PriceBasis>
        label={t("factory.ownerIntelligence.priceBasis")}
        value={pricing.basis}
        options={labels}
        onChange={(basis) => onChange("pricing", { basis })}
      />
      <ChoiceField<IntelligenceConfig["pricing"]["timing"]>
        label={t("factory.ownerIntelligence.priceDate")}
        value={pricing.timing}
        options={{
          current: t("factory.ownerIntelligence.todaysPrice"),
          historical: t("factory.ownerIntelligence.priceOnTheProductionDay"),
        }}
        onChange={(timing) => onChange("pricing", { timing })}
      />
      {pricing.basis === "destination" && (
        <div className="space-y-1">
          <Label className="text-sm">{t("factory.ownerIntelligence.destination")}</Label>
          <OptionPicker
            label={t("factory.ownerIntelligence.destination")}
            placeholder={t("factory.ownerIntelligence.chooseADestination")}
            options={choices.destinations}
            selected={pricing.destination ? [pricing.destination] : []}
            onChange={([destination]) => onChange("pricing", { destination: destination ?? null })}
            className="h-9 w-full"
          />
        </div>
      )}
      <SwitchField
        label={t("factory.ownerIntelligence.countTheValueOfWipers")}
        checked={pricing.includeWiperValue}
        onChange={(includeWiperValue) => onChange("pricing", { includeWiperValue })}
      />
    </Fields>
  );
}

export function RawCostSection({ config, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { rawCost } = config;
  return (
    <Fields title={t("factory.ownerIntelligence.rawMaterialCost")}>
      <ChoiceField<IntelligenceConfig["rawCost"]["basis"]>
        label={t("factory.ownerIntelligence.costPerKgFrom")}
        value={rawCost.basis}
        options={{
          cumulative_rate: t("factory.ownerIntelligence.theRateProductionProfitUses"),
          bale_cost: t("factory.ownerIntelligence.theCostStoredOnEachBale"),
        }}
        onChange={(basis) => onChange("rawCost", { basis })}
      />
      <SwitchField
        label={t("factory.ownerIntelligence.addTheCostOfRecordedWaste")}
        checked={rawCost.includeWaste}
        onChange={(includeWaste) => onChange("rawCost", { includeWaste })}
      />
    </Fields>
  );
}

export function ExpenseSection(props: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { expenses } = props.config;
  const { assumptions } = expenses;
  const amount = (key: keyof ExpenseAssumptions, label: string) => (
    <NumberField
      label={label}
      unit="USD"
      value={assumptions[key]}
      onChange={(value) => props.onChange("expenses", { assumptions: { ...assumptions, [key]: value } })}
    />
  );
  return (
    <>
      <ExpenseRules {...props} />
      <Fields title={t("factory.ownerIntelligence.spreading")}>
        <ChoiceField<IntelligenceConfig["expenses"]["allocation"]>
          label={t("factory.ownerIntelligence.recordedExpensesCount")}
          value={expenses.allocation}
          options={{
            recorded_date: t("factory.ownerIntelligence.onTheDayTheyWereRecorded"),
            monthly_spread: t("factory.ownerIntelligence.spreadOverTheMonthsWorkingDays"),
            recent_average: t("factory.ownerIntelligence.averageOfTheLastDays"),
          }}
          onChange={(allocation) => props.onChange("expenses", { allocation })}
        />
      </Fields>
      <Fields
        title={t("factory.ownerIntelligence.assumptions")}
        hint={t("factory.ownerIntelligence.usedOnlyForACostWithNo")}
      >
        {amount("electricityPerKg", t("factory.ownerIntelligence.electricityPerKg"))}
        {amount("generatorPerDay", t("factory.ownerIntelligence.generatorPerWorkingDay"))}
        {amount("packagingPerBale", t("factory.ownerIntelligence.packagingPerBale"))}
        {amount("otherDirectPerKg", t("factory.ownerIntelligence.otherDirectCostPerKg"))}
        {amount("indirectPerMonth", t("factory.ownerIntelligence.indirectExpensesPerMonth"))}
      </Fields>
    </>
  );
}

export function LaborSection({ config, choices, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { labor } = config;
  return (
    <Fields
      title={t("factory.ownerIntelligence.labor")}
      hint={t("factory.ownerIntelligence.salaryPaymentsAdvancesAndLoanRepaymentsAre")}
    >
      <ChoiceField<IntelligenceConfig["labor"]["source"]>
        label={t("factory.ownerIntelligence.laborCostFrom")}
        value={labor.source}
        options={{
          accrual: t("factory.ownerIntelligence.attendanceAndWages"),
          payroll: t("factory.ownerIntelligence.payrollRecords"),
          per_kg: t("factory.ownerIntelligence.aFixedRatePerKg"),
        }}
        onChange={(source) => onChange("labor", { source })}
      />
      <ChoiceField<IntelligenceConfig["labor"]["behaviour"]>
        label={t("factory.ownerIntelligence.inTheBreakEvenLaborIs")}
        value={labor.behaviour}
        options={{ fixed: t("factory.ownerIntelligence.fixed"), variable: t("factory.ownerIntelligence.variable") }}
        onChange={(behaviour) => onChange("labor", { behaviour })}
      />
      {labor.source === "per_kg" && (
        <NumberField
          label={t("factory.ownerIntelligence.laborRatePerKg")}
          unit="USD"
          value={labor.perKg}
          onChange={(perKg) => onChange("labor", { perKg })}
        />
      )}
      <div className="space-y-1">
        <Label className="text-sm">{t("factory.ownerIntelligence.indirectDepartments")}</Label>
        <OptionPicker
          multiple
          label={t("factory.ownerIntelligence.indirectDepartments")}
          placeholder={t("factory.ownerIntelligence.none")}
          options={choices.departments}
          selected={labor.indirectDepartments}
          onChange={(indirectDepartments) => onChange("labor", { indirectDepartments })}
          className="h-9 w-full"
        />
      </div>
      <SwitchField
        label={t("factory.ownerIntelligence.countOfficeEmployeesAsIndirectLabor")}
        checked={labor.includeOfficeEmployees}
        onChange={(includeOfficeEmployees) => onChange("labor", { includeOfficeEmployees })}
      />
    </Fields>
  );
}
