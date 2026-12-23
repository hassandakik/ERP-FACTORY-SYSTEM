import { useState } from "react";
import type { PlanningReport, ReportRow } from "@shared/factoryIntelligence/report";
import type { PlanningScenario } from "@shared/factoryIntelligence/requests";
import { NumericInput } from "@/components/ui/numeric-input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { IntelligencePage } from "./IntelligencePage";
import { PlanningControls } from "./PlanningControls";

/** A manual quantity replaces the suggestion in this analysis; an empty box returns to it. */
function withOverride(plan: PlanningScenario, key: string, text: string): PlanningScenario {
  const { [key]: _previous, ...others } = plan.overrides;
  const bales = Number(text);
  if (text === "" || !Number.isInteger(bales) || bales < 0) return { ...plan, overrides: others };
  return { ...plan, overrides: { ...others, [key]: bales } };
}

export function PlanningPage() {
  const { t } = useModuleTranslation(factoryCatalog);
  const [applied, setApplied] = useState<PlanningScenario | null>(null);
  const [draft, setDraft] = useState<PlanningScenario | null>(null);
  const apply = (plan: PlanningScenario | null) => {
    setApplied(plan);
    setDraft(null);
  };
  return (
    <IntelligencePage<PlanningReport>
      feature="production-planning"
      params={applied ? { plan: JSON.stringify(applied) } : {}}
      onResetFilters={() => apply(null)}
    >
      {({ report }) => {
        const plan = draft ?? applied ?? report.choices;
        const input = (row: ReportRow) => (
          <NumericInput
            className="h-8 w-24"
            allowDecimal={false}
            min={0}
            max={1_000_000}
            aria-label={t("factory.ownerIntelligence.manualBalesForItem", { item: String(row.label ?? "") })}
            value={plan.overrides[String(row.key)] ?? ""}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => setDraft(withOverride(plan, String(row.key), event.target.value))}
          />
        );
        return {
          controls: (
            <PlanningControls
              report={report}
              draft={plan}
              changed={draft !== null}
              onDraft={setDraft}
              onApply={apply}
              onReset={() => apply(null)}
            />
          ),
          rowActions: { plan: { header: t("factory.ownerIntelligence.manualBales"), render: input } },
        };
      }}
    </IntelligencePage>
  );
}
