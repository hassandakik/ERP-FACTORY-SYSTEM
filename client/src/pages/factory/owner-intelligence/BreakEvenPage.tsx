import { useState } from "react";
import type { BreakEvenReport } from "@shared/factoryIntelligence/report";
import type { BreakEvenScenario, SavedScenario } from "@shared/factoryIntelligence/requests";
import { SectionCard } from "@/components/SectionCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { IntelligencePage } from "./IntelligencePage";
import { NumberField } from "./NumberField";
import { ScenarioBar } from "./ScenarioBar";
import { breakEvenTable } from "./scenarioReports";
import { useScenarioText } from "./useScenarioText";

const NO_CHANGE: BreakEvenScenario = { fixedPercent: 0, valuePercent: 0, variablePercent: 0 };

export function BreakEvenPage() {
  const { t } = useModuleTranslation(factoryCatalog);
  const text = useScenarioText();
  const [inputs, setInputs] = useState(NO_CHANGE);
  const [compared, setCompared] = useState<SavedScenario<BreakEvenScenario>[]>([]);
  const reset = () => {
    setInputs(NO_CHANGE);
    setCompared([]);
  };
  const field = (key: keyof BreakEvenScenario, label: string) => (
    <NumberField
      label={label}
      min={-100}
      max={1000}
      value={inputs[key]}
      onChange={(value) => setInputs({ ...inputs, [key]: value ?? 0 })}
    />
  );
  const controls = (
    <SectionCard
      title={t("factory.ownerIntelligence.tryOtherCostsAndPrices")}
      description={t("factory.ownerIntelligence.theScenarioTableBelowShowsTheResult")}
      contentClassName="space-y-4"
      className="print:hidden"
      data-testid="break-even-controls"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {field("fixedPercent", t("factory.ownerIntelligence.fixedCostChangePercent"))}
        {field("valuePercent", t("factory.ownerIntelligence.sellingValueChangePercent"))}
        {field("variablePercent", t("factory.ownerIntelligence.variableCostChangePercent"))}
      </div>
      <ScenarioBar<BreakEvenScenario>
        feature="break-even"
        current={inputs}
        onLoad={setInputs}
        onReset={reset}
        compared={compared.map((scenario) => scenario.id)}
        onCompare={(_ids, scenarios) => setCompared(scenarios)}
      />
    </SectionCard>
  );
  return (
    <IntelligencePage<BreakEvenReport> feature="break-even" onResetFilters={reset}>
      {({ report }) => ({
        controls,
        shown: { ...report, tables: [breakEvenTable(report.point, inputs, compared, text), ...report.tables] },
      })}
    </IntelligencePage>
  );
}
