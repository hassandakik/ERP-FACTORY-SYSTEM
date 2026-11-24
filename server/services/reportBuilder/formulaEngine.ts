import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { FORMULA_LIMITS, formulaReferenceKey } from "@shared/reportBuilder/formulaDefinition";
import { WorksheetLayoutError, type PlannedWorksheet, type PlannedCell, type WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import { equalUnit } from "@shared/reportBuilder/formulaUnits";
import { applyArithmetic, boundedAmount, checked, type NumericFormulaValue } from "./formulaArithmetic";
import { evaluateTableReference } from "./formulaTableReferences";

const cellKey = (row: number, column: number) => row + ":" + column;
const fail = (): never => { throw new WorksheetLayoutError("FORMULA_REFERENCE", "Formula reference unavailable"); };

/** Evaluate only validated instruction graphs against the same authorized layout.
 * No eval, SQL, raw Excel expression, network call or fresh database read.
 */
export function evaluateReportFormulas(definition: TemplateDefinition, sheets: readonly PlannedWorksheet[]): {
  sheets: PlannedWorksheet[]; formulaResults: NonNullable<WorksheetPlan["formulaResults"]>;
} {
  const bySheet = new Map(sheets.map((sheet) => [sheet.key, sheet]));
  const definitions = new Map(definition.worksheets.flatMap((sheet) =>
    sheet.sections.map((section) => [formulaReferenceKey(sheet.key, section.key), section] as const)));
  const cells = new Map(sheets.map((sheet) => [sheet.key, new Map(sheet.cells.map((cell) => [cellKey(cell.row, cell.column), cell]))]));
  const added = new Map<string, PlannedCell[]>();
  const results = new Map<string, NumericFormulaValue>();
  const visiting = new Set<string>();
  let reads = 0;
  const consume = (count: number) => {
    reads += count;
    if (reads > FORMULA_LIMITS.rangeReads) throw new WorksheetLayoutError("FORMULA_LIMIT", "Formula range-read budget exceeded");
  };
  function evaluate(sheetKey: string, sectionKey: string): NumericFormulaValue {
    const key = formulaReferenceKey(sheetKey, sectionKey);
    const existing = results.get(key);
    if (existing) return existing;
    if (visiting.has(key)) throw new WorksheetLayoutError("FORMULA_CYCLE", "Circular formula reference");
    const section = definitions.get(key);
    const sheet = bySheet.get(sheetKey);
    const range = sheet?.sections.find((s) => s.key === sectionKey);
    if (section?.kind !== "formula" || !sheet || !range) return fail();
    visiting.add(key);
    const values = new Map<string, NumericFormulaValue>();
    for (const node of section.formula.instructions) {
      let result: NumericFormulaValue;
      if (node.op === "constant") result = checked(boundedAmount(node.value), node.unit);
      else if (node.op === "formula") result = evaluate(node.sheetKey, node.sectionKey);
      else if ("sheetKey" in node) {
        const target = definitions.get(formulaReferenceKey(node.sheetKey, node.sectionKey));
        const targetSheet = bySheet.get(node.sheetKey);
        const targetRange = targetSheet?.sections.find((s) => s.key === node.sectionKey);
        if (target?.kind !== "table" || !targetSheet || !targetRange) return fail();
        result = evaluateTableReference(node, target, targetRange,
          (row, col) => cells.get(node.sheetKey)?.get(cellKey(row, col)), consume);
      } else result = applyArithmetic(node, values);
      values.set(node.key, result);
    }
    const value = values.get(section.formula.result);
    if (!value) return fail();
    if (!equalUnit(value.unit, section.formula.unit)) throw new WorksheetLayoutError("FORMULA_UNIT", "Formula output unit differs from declared unit");
    const planned: PlannedCell = { row: range.bounds.top, column: range.bounds.left, value: value.amount.toFixed(), type: "decimal", role: "label" };
    const list = added.get(sheetKey) ?? [];
    list.push(planned);
    added.set(sheetKey, list);
    results.set(key, value);
    visiting.delete(key);
    return value;
  }
  const provenance: NonNullable<WorksheetPlan["formulaResults"]>[number][] = [];
  for (const sheet of definition.worksheets) for (const section of sheet.sections) {
    if (section.kind !== "formula") continue;
    const result = evaluate(sheet.key, section.key);
    provenance.push({ sheetKey: sheet.key, sectionKey: section.key, value: result.amount.toFixed(), unit: result.unit });
  }
  return { sheets: sheets.map((sheet) => ({ ...sheet, cells: [...sheet.cells, ...(added.get(sheet.key) ?? [])] })), formulaResults: provenance };
}
