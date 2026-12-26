import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { financialConfigSchema, type FinancialConfig } from "@shared/reportBuilder/financialAnalysis";
import type { TemplateDefinition, TemplateFinancial } from "@shared/reportBuilder/templateDefinition";
import {
  FinancialColumnToggles,
  FinancialGroupBuilder,
  FinancialTotalOptions,
  PresentationSelect,
} from "./FinancialMappingSections";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
const defaults: FinancialConfig["columns"] = [
  { field: "label", header: "Account / group" },
  { field: "companyId", header: "Company ID" },
  { field: "rowType", header: "Row type" },
  { field: "currency", header: "Currency" },
  { field: "sign", header: "Sign convention" },
  { field: "closing", header: "Closing balance" },
];
interface Props {
  definition: TemplateDefinition;
  section?: TemplateFinancial;
  disabled: boolean;
  onApply: (config: FinancialConfig) => boolean;
}
export function FinancialMappingEditor({ definition, section, disabled, onApply }: Props) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const initial = section?.financial;
  const [groups, setGroups] = useState<FinancialConfig["groups"]>(initial?.groups ?? []);
  const [columns, setColumns] = useState<FinancialConfig["columns"]>(initial?.columns ?? defaults);
  const [presentation, setPresentation] = useState<FinancialConfig["presentation"]>(initial?.presentation ?? "both");
  const [grandTotal, setGrandTotal] = useState(initial?.grandTotal ?? false);
  const [assumed, setAssumed] = useState(initial?.allowAssumedOpeningSide ?? false);
  const [elimination, setElimination] = useState(initial?.elimination?.bindingKey ?? "");
  const [error, setError] = useState("");
  function apply() {
    try {
      const config = financialConfigSchema.parse({
        groups,
        columns,
        presentation,
        grandTotal,
        allowAssumedOpeningSide: assumed,
        ...(elimination ? { elimination: { mode: "matched-full-account-pairs", bindingKey: elimination } } : {}),
      });
      if (onApply(config)) setError("");
    } catch {
      setError("Invalid groups, columns, sign convention or consolidation configuration.");
    }
  }
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded border p-3">
      <legend className="px-1 font-medium">{t("report-builder.financialAnalysis")}</legend>
      <p className="text-xs text-muted-foreground">{t("report-builder.selectExplicit")}</p>
      <FinancialGroupBuilder definition={definition} groups={groups} setGroups={setGroups} />
      <PresentationSelect value={presentation} onChange={setPresentation} />
      <FinancialColumnToggles columns={columns} setColumns={setColumns} />
      <FinancialTotalOptions
        definition={definition}
        grandTotal={grandTotal}
        setGrandTotal={setGrandTotal}
        assumed={assumed}
        setAssumed={setAssumed}
        elimination={elimination}
        setElimination={setElimination}
      />
      {error && (
        <p role="alert" className="text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      <Button type="button" disabled={!groups.length} onClick={apply}>
        {t("report-builder.applyFinancial")}
      </Button>
    </fieldset>
  );
}
