import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  reportFormulaSchema,
  type ReportFormula,
  type FormulaInstruction,
  type FormulaUnit,
} from "@shared/reportBuilder/formulaDefinition";
import { FINANCIAL_METRICS } from "@shared/reportBuilder/financialAnalysis";
import { tableTotalUnit, equalUnit } from "@shared/reportBuilder/formulaUnits";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderText, reportBuilderCatalog } from "@/i18n/catalog/report-builder";
type Reference = { label: string; node: FormulaInstruction; unit: FormulaUnit };
type Sheet = TemplateDefinition["worksheets"][number];
type Section = Sheet["sections"][number];
type FinancialSection = Extract<Section, { kind: "financial" }>;
const FINANCIAL_UNIT: FormulaUnit = { kind: "currency", code: "USD" };
function tableTotalChoices(sheet: Sheet, s: Extract<Section, { kind: "table" }>): Reference[] {
  return s.totals.map((t) => ({
    label: reportBuilderText("report-builder.nameKeyTargetfieldTotal", {
      name: sheet.name,
      key: s.key,
      targetField: t.targetField,
    }),
    node: { key: "a", op: "total", sheetKey: sheet.key, sectionKey: s.key, field: t.targetField },
    unit: tableTotalUnit(t),
  }));
}
function financialMetricChoices(
  sheet: Sheet,
  s: FinancialSection,
  prefix: string,
  target: Extract<FormulaInstruction, { op: "financial" }>["target"]
): Reference[] {
  return FINANCIAL_METRICS.map((metric) => ({
    label: sheet.name + " / " + prefix + metric,
    node: { key: "a", op: "financial", sheetKey: sheet.key, sectionKey: s.key, target, metric },
    unit: { ...FINANCIAL_UNIT },
  }));
}
function financialChoices(sheet: Sheet, s: FinancialSection): Reference[] {
  const groups = s.financial.groups.flatMap((group) =>
    financialMetricChoices(sheet, s, group.label + " / ", { kind: "group", groupKey: group.key })
  );
  const grand = s.financial.grandTotal
    ? financialMetricChoices(sheet, s, reportBuilderText("report-builder.keyGrandTotal", { key: s.key }), {
        kind: "grand",
      })
    : [];
  return [...groups, ...grand];
}
function sectionChoices(sheet: Sheet, s: Section): Reference[] {
  if (s.kind === "table") return tableTotalChoices(sheet, s);
  if (s.kind === "financial") return financialChoices(sheet, s);
  if (s.kind === "formula")
    return [
      {
        label: sheet.name + " / " + s.key,
        node: { key: "a", op: "formula", sheetKey: sheet.key, sectionKey: s.key },
        unit: s.formula.unit,
      },
    ];
  return [];
}
export function formulaChoices(definition: TemplateDefinition): Reference[] {
  return definition.worksheets.flatMap((sheet) => sheet.sections.flatMap((s) => sectionChoices(sheet, s)));
}
export function buildReferenceFormula(
  a: Reference,
  b: Reference | undefined,
  op: "reference" | "add" | "subtract" | "divide"
): ReportFormula {
  if (op === "reference")
    return reportFormulaSchema.parse({ unit: a.unit, instructions: [{ ...a.node, key: "a" }], result: "a" });
  if (!b || !equalUnit(a.unit, b.unit)) throw Error(reportBuilderText("report-builder.selectTwoCompatibleUnits"));
  const arithmetic =
    op === "divide"
      ? { key: "result", op, left: "a", right: "b", scale: 6 }
      : { key: "result", op, left: "a", right: "b" };
  return reportFormulaSchema.parse({
    unit: op === "divide" ? { kind: "scalar" } : a.unit,
    instructions: [{ ...a.node, key: "a" }, { ...b.node, key: "b" }, arithmetic],
    result: "result",
  });
}
type FormulaOperation = "reference" | "add" | "subtract" | "divide";
function isFormulaOperation(v: string): v is FormulaOperation {
  return v === "reference" || v === "add" || v === "subtract" || v === "divide";
}
function ReferenceSelect({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: readonly Reference[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t: mt } = useModuleTranslation(reportBuilderCatalog);
  return (
    <select
      aria-label={label}
      className="w-full rounded border bg-background p-2"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{mt("report-builder.chooseResult")}</option>
      {choices.map((c, i) => (
        <option value={i} key={i}>
          {c.label}
        </option>
      ))}
    </select>
  );
}
function OperationSelect({ value, onChange }: { value: FormulaOperation; onChange: (op: FormulaOperation) => void }) {
  const { t: mt } = useModuleTranslation(reportBuilderCatalog);
  return (
    <select
      aria-label={mt("report-builder.formulaOperation")}
      className="w-full rounded border bg-background p-2"
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        if (isFormulaOperation(v)) onChange(v);
      }}
    >
      <option value="reference">{mt("report-builder.reference")}</option>
      <option value="add">{mt("report-builder.add")}</option>
      <option value="subtract">{mt("report-builder.subtract")}</option>
      <option value="divide">{mt("report-builder.ratio")}</option>
    </select>
  );
}
export function FormulaMappingEditor({
  definition,
  disabled,
  onApply,
}: {
  definition: TemplateDefinition;
  disabled: boolean;
  onApply: (formula: ReportFormula) => boolean;
}) {
  const { t: mt } = useModuleTranslation(reportBuilderCatalog);
  const choices = formulaChoices(definition);
  const [a, setA] = useState(""),
    [b, setB] = useState(""),
    [op, setOp] = useState<FormulaOperation>("reference"),
    [error, setError] = useState("");
  const insert = () => {
    try {
      const first = choices[Number(a)];
      if (!first) throw Error(mt("report-builder.referenceUnavailable"));
      if (onApply(buildReferenceFormula(first, b ? choices[Number(b)] : undefined, op))) setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : mt("report-builder.invalidFormula"));
    }
  };
  return (
    <fieldset disabled={disabled} className="space-y-2 rounded border p-3">
      <legend className="px-1 font-medium">{mt("report-builder.insertCalculated")}</legend>
      <p className="text-xs text-muted-foreground">{mt("report-builder.buildTypedReference")}</p>
      <ReferenceSelect label={mt("report-builder.firstFormula")} choices={choices} value={a} onChange={setA} />
      <OperationSelect value={op} onChange={setOp} />
      {op !== "reference" && (
        <ReferenceSelect label={mt("report-builder.secondFormula")} choices={choices} value={b} onChange={setB} />
      )}
      {error && (
        <ErrorText role="alert" className="text-destructive">
          {error}
        </ErrorText>
      )}
      <Button type="button" disabled={!a || (op !== "reference" && !b)} onClick={insert}>
        {mt("report-builder.insertFormula")}
      </Button>
    </fieldset>
  );
}
