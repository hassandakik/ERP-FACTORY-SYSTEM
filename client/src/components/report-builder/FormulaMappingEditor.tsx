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
type Reference = { label: string; node: FormulaInstruction; unit: FormulaUnit };
export function formulaChoices(definition: TemplateDefinition): Reference[] {
  const out: Reference[] = [];
  for (const sheet of definition.worksheets)
    for (const s of sheet.sections) {
      if (s.kind === "table")
        for (const t of s.totals)
          out.push({
            label: sheet.name + " / " + s.key + " / " + t.targetField + " total",
            node: { key: "a", op: "total", sheetKey: sheet.key, sectionKey: s.key, field: t.targetField },
            unit: tableTotalUnit(t),
          });
      if (s.kind === "financial") {
        for (const group of s.financial.groups)
          for (const metric of FINANCIAL_METRICS)
            out.push({
              label: sheet.name + " / " + group.label + " / " + metric,
              node: {
                key: "a",
                op: "financial",
                sheetKey: sheet.key,
                sectionKey: s.key,
                target: { kind: "group", groupKey: group.key },
                metric,
              },
              unit: { kind: "currency", code: "USD" },
            });
        if (s.financial.grandTotal)
          for (const metric of FINANCIAL_METRICS)
            out.push({
              label: sheet.name + " / " + s.key + " grand total / " + metric,
              node: {
                key: "a",
                op: "financial",
                sheetKey: sheet.key,
                sectionKey: s.key,
                target: { kind: "grand" },
                metric,
              },
              unit: { kind: "currency", code: "USD" },
            });
      }
      if (s.kind === "formula")
        out.push({
          label: sheet.name + " / " + s.key,
          node: { key: "a", op: "formula", sheetKey: sheet.key, sectionKey: s.key },
          unit: s.formula.unit,
        });
    }
  return out;
}
export function buildReferenceFormula(
  a: Reference,
  b: Reference | undefined,
  op: "reference" | "add" | "subtract" | "divide"
): ReportFormula {
  if (op === "reference")
    return reportFormulaSchema.parse({ unit: a.unit, instructions: [{ ...a.node, key: "a" }], result: "a" });
  if (!b || !equalUnit(a.unit, b.unit)) throw Error("Select two compatible units");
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
export function FormulaMappingEditor({
  definition,
  disabled,
  onApply,
}: {
  definition: TemplateDefinition;
  disabled: boolean;
  onApply: (formula: ReportFormula) => boolean;
}) {
  const choices = formulaChoices(definition);
  const [a, setA] = useState(""),
    [b, setB] = useState(""),
    [op, setOp] = useState<"reference" | "add" | "subtract" | "divide">("reference"),
    [error, setError] = useState("");
  return (
    <fieldset disabled={disabled} className="space-y-2 rounded border p-3">
      <legend className="px-1 font-medium">Insert calculated result</legend>
      <p className="text-xs text-muted-foreground">
        Build a typed reference, addition, subtraction or ratio. Advanced graphs remain available in section
        configuration.
      </p>
      <select
        aria-label="First formula reference"
        className="w-full rounded border bg-background p-2"
        value={a}
        onChange={(e) => setA(e.target.value)}
      >
        <option value="">Choose result</option>
        {choices.map((c, i) => (
          <option value={i} key={i}>
            {c.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Formula operation"
        className="w-full rounded border bg-background p-2"
        value={op}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "reference" || v === "add" || v === "subtract" || v === "divide") setOp(v);
        }}
      >
        <option value="reference">Reference</option>
        <option value="add">Add</option>
        <option value="subtract">Subtract</option>
        <option value="divide">Ratio</option>
      </select>
      {op !== "reference" && (
        <select
          aria-label="Second formula reference"
          className="w-full rounded border bg-background p-2"
          value={b}
          onChange={(e) => setB(e.target.value)}
        >
          <option value="">Choose result</option>
          {choices.map((c, i) => (
            <option key={i} value={i}>
              {c.label}
            </option>
          ))}
        </select>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button
        type="button"
        disabled={!a || (op !== "reference" && !b)}
        onClick={() => {
          try {
            const first = choices[Number(a)];
            if (!first) throw Error("Reference unavailable");
            if (onApply(buildReferenceFormula(first, b ? choices[Number(b)] : undefined, op))) setError("");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Invalid formula");
          }
        }}
      >
        Insert formula at selected cell
      </Button>
    </fieldset>
  );
}
