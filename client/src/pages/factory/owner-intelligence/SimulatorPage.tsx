import { useState } from "react";
import { EMPTY_SIMULATION, type SimulatorInputs } from "@shared/factoryIntelligence/breakEven";
import type { SimulatorReport } from "@shared/factoryIntelligence/report";
import type { SavedScenario } from "@shared/factoryIntelligence/requests";
import { type FeatureParts, IntelligencePage } from "./IntelligencePage";
import { type BasisChoice, basisParams, PriceBasisSelect, SETTINGS_BASIS } from "./PriceBasisSelect";
import { ScenarioBar } from "./ScenarioBar";
import { simulatorTables } from "./scenarioReports";
import { SimulatorControls } from "./SimulatorControls";
import { useScenarioText } from "./useScenarioText";

export function SimulatorPage() {
  const text = useScenarioText();
  const [basis, setBasis] = useState<BasisChoice>(SETTINGS_BASIS);
  const [inputs, setInputs] = useState<SimulatorInputs>(EMPTY_SIMULATION);
  const [compared, setCompared] = useState<SavedScenario<SimulatorInputs>[]>([]);
  const reset = () => {
    setInputs(EMPTY_SIMULATION);
    setCompared([]);
  };
  const parts = (report: SimulatorReport): FeatureParts<SimulatorReport> => {
    const { kpis, tables, next } = simulatorTables(report.baseline, inputs, compared, text);
    return {
      shown: { ...report, kpis, tables },
      controls: (
        <div className="space-y-3 print:hidden">
          <PriceBasisSelect value={basis} onChange={setBasis} destinations={report.destinations} />
          <ScenarioBar<SimulatorInputs>
            feature="price-simulator"
            current={inputs}
            // A scenario saved before a new input existed starts that input at zero.
            onLoad={(payload) => setInputs({ ...EMPTY_SIMULATION, ...payload })}
            onReset={reset}
            compared={compared.map((scenario) => scenario.id)}
            onCompare={(_ids, scenarios) => setCompared(scenarios)}
          />
          <SimulatorControls baseline={report.baseline} inputs={inputs} totals={next} onChange={setInputs} />
        </div>
      ),
    };
  };
  return (
    <IntelligencePage<SimulatorReport>
      feature="price-simulator"
      params={basisParams(basis)}
      onResetFilters={() => {
        setBasis(SETTINGS_BASIS);
        reset();
      }}
    >
      {({ report }) => parts(report)}
    </IntelligencePage>
  );
}
