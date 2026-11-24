import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { FORMULA_LIMITS, formulaReferenceKey, type FormulaInstruction } from "@shared/reportBuilder/formulaDefinition";
import {
  WorksheetLayoutError,
  type PlannedWorksheet,
  type PlannedCell,
  type WorksheetPlan,
} from "@shared/reportBuilder/worksheetLayout";
import { equalUnit } from "@shared/reportBuilder/formulaUnits";
import { applyArithmetic, boundedAmount, checked, type NumericFormulaValue } from "./formulaArithmetic";
import { evaluateTableReference, type TableReference } from "./formulaTableReferences";
import type { FinancialSectionResult } from "@shared/reportBuilder/financialAnalysis";
import { accountIdentityKey } from "@shared/reportBuilder/dataSources";
import { propagateFinancialLineage } from "./financialFormulaLineage";

const cellKey = (row: number, column: number) => row + ":" + column;
const fail = (): never => {
  throw new WorksheetLayoutError("FORMULA_REFERENCE", "Formula reference unavailable");
};

type Instruction = FormulaInstruction;
type FinancialInstruction = Extract<Instruction, { op: "financial" }>;
type Lineage = Map<string, ReadonlySet<string>>;
type FormulaProvenance = NonNullable<WorksheetPlan["formulaResults"]>[number];

/** Evaluation state for one plan: memoized results, cycle detection and a shared range-read budget. */
class ReportFormulaEvaluator {
  private readonly bySheet: Map<string, PlannedWorksheet>;
  private readonly definitions: Map<string, TemplateDefinition["worksheets"][number]["sections"][number]>;
  private readonly cells: Map<string, Map<string, PlannedCell>>;
  private readonly financial: Map<string, FinancialSectionResult>;
  readonly added = new Map<string, PlannedCell[]>();
  private readonly results = new Map<string, NumericFormulaValue>();
  private readonly visiting = new Set<string>();
  private readonly lineage: Lineage = new Map();
  private reads = 0;

  constructor(
    definition: TemplateDefinition,
    sheets: readonly PlannedWorksheet[],
    financialResults: readonly FinancialSectionResult[]
  ) {
    this.bySheet = new Map(sheets.map((sheet) => [sheet.key, sheet]));
    this.definitions = new Map(
      definition.worksheets.flatMap((sheet) =>
        sheet.sections.map((section) => [formulaReferenceKey(sheet.key, section.key), section] as const)
      )
    );
    this.cells = new Map(
      sheets.map((sheet) => [sheet.key, new Map(sheet.cells.map((cell) => [cellKey(cell.row, cell.column), cell]))])
    );
    this.financial = new Map(
      financialResults.map((item) => [formulaReferenceKey(item.sheetKey, item.sectionKey), item])
    );
  }

  private readonly consume = (count: number) => {
    this.reads += count;
    if (this.reads > FORMULA_LIMITS.rangeReads)
      throw new WorksheetLayoutError("FORMULA_LIMIT", "Formula range-read budget exceeded");
  };

  evaluate(sheetKey: string, sectionKey: string): NumericFormulaValue {
    const key = formulaReferenceKey(sheetKey, sectionKey);
    const existing = this.results.get(key);
    if (existing) return existing;
    if (this.visiting.has(key)) throw new WorksheetLayoutError("FORMULA_CYCLE", "Circular formula reference");
    const { section, range } = this.formulaTarget(key, sheetKey, sectionKey);
    this.visiting.add(key);
    const values = new Map<string, NumericFormulaValue>();
    const localLineage: Lineage = new Map();
    for (const node of section.formula.instructions) {
      const result = this.instructionValue(node, values, localLineage);
      if (node.op !== "financial") this.consume(localLineage.get(node.key)?.size ?? 0);
      values.set(node.key, result);
    }
    const value = values.get(section.formula.result);
    if (!value) return fail();
    if (!equalUnit(value.unit, section.formula.unit))
      throw new WorksheetLayoutError("FORMULA_UNIT", "Formula output unit differs from declared unit");
    this.addFormulaCell(sheetKey, range.bounds, value);
    this.results.set(key, value);
    this.lineage.set(key, localLineage.get(section.formula.result) ?? new Set());
    this.visiting.delete(key);
    return value;
  }

  private formulaTarget(key: string, sheetKey: string, sectionKey: string) {
    const section = this.definitions.get(key);
    const sheet = this.bySheet.get(sheetKey);
    const range = sheet?.sections.find((s) => s.key === sectionKey);
    if (section?.kind !== "formula" || !sheet || !range) return fail();
    return { section, range };
  }

  private addFormulaCell(sheetKey: string, bounds: { top: number; left: number }, value: NumericFormulaValue) {
    const planned: PlannedCell = {
      row: bounds.top,
      column: bounds.left,
      value: value.amount.toFixed(),
      type: "decimal",
      role: "label",
    };
    const list = this.added.get(sheetKey) ?? [];
    list.push(planned);
    this.added.set(sheetKey, list);
  }

  private instructionValue(
    node: Instruction,
    values: Map<string, NumericFormulaValue>,
    localLineage: Lineage
  ): NumericFormulaValue {
    if (node.op === "constant") return checked(boundedAmount(node.value), node.unit);
    if (node.op === "formula") {
      const result = this.evaluate(node.sheetKey, node.sectionKey);
      localLineage.set(node.key, this.lineage.get(formulaReferenceKey(node.sheetKey, node.sectionKey)) ?? new Set());
      return result;
    }
    if (node.op === "financial") return this.financialValue(node, localLineage);
    if ("sheetKey" in node) return this.tableValue(node);
    localLineage.set(node.key, propagateFinancialLineage(node, localLineage));
    return applyArithmetic(node, values);
  }

  private financialValue(node: FinancialInstruction, localLineage: Lineage): NumericFormulaValue {
    const section = this.financial.get(formulaReferenceKey(node.sheetKey, node.sectionKey));
    const target = node.target;
    const group =
      target.kind === "grand" ? section?.grandTotal : section?.groups.find((g) => g.key === target.groupKey);
    if (!section || !group) return fail();
    const result = checked(boundedAmount(group.values[node.metric]), { kind: "currency", code: "USD" });
    this.consume(group.members.length);
    localLineage.set(
      node.key,
      new Set(
        group.members.map((member) =>
          JSON.stringify([accountIdentityKey(member), node.metric, section.from, section.asOf])
        )
      )
    );
    return result;
  }

  private tableValue(node: TableReference): NumericFormulaValue {
    const target = this.definitions.get(formulaReferenceKey(node.sheetKey, node.sectionKey));
    const targetSheet = this.bySheet.get(node.sheetKey);
    const targetRange = targetSheet?.sections.find((s) => s.key === node.sectionKey);
    if (target?.kind !== "table" || !targetSheet || !targetRange) return fail();
    return evaluateTableReference(
      node,
      target,
      targetRange,
      (row, col) => this.cells.get(node.sheetKey)?.get(cellKey(row, col)),
      this.consume
    );
  }
}

/** Evaluate only validated instruction graphs against the same authorized layout.
 * No eval, SQL, raw Excel expression, network call or fresh database read.
 */
export function evaluateReportFormulas(
  definition: TemplateDefinition,
  sheets: readonly PlannedWorksheet[],
  financialResults: readonly FinancialSectionResult[] = []
): {
  sheets: PlannedWorksheet[];
  formulaResults: NonNullable<WorksheetPlan["formulaResults"]>;
} {
  const evaluator = new ReportFormulaEvaluator(definition, sheets, financialResults);
  const provenance: FormulaProvenance[] = [];
  for (const sheet of definition.worksheets)
    for (const section of sheet.sections) {
      if (section.kind !== "formula") continue;
      const result = evaluator.evaluate(sheet.key, section.key);
      provenance.push({
        sheetKey: sheet.key,
        sectionKey: section.key,
        value: result.amount.toFixed(),
        unit: result.unit,
      });
    }
  return {
    sheets: sheets.map((sheet) => ({ ...sheet, cells: [...sheet.cells, ...(evaluator.added.get(sheet.key) ?? [])] })),
    formulaResults: provenance,
  };
}
