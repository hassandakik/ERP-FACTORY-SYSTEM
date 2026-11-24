import Decimal from "decimal.js";
import type { FormulaInstruction } from "@shared/reportBuilder/formulaDefinition";
import type { TemplateTable } from "@shared/reportBuilder/templateDefinition";
import type { SectionRange, PlannedCell } from "@shared/reportBuilder/worksheetLayout";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { recordsUnit, tableTotalUnit } from "@shared/reportBuilder/formulaUnits";
import { boundedAmount, checked, type NumericFormulaValue } from "./formulaArithmetic";

type TableReference = Extract<FormulaInstruction, { sheetKey: string }> & {
  op: Exclude<FormulaInstruction["op"], "formula">;
};
const fail = (): never => {
  throw new WorksheetLayoutError("FORMULA_REFERENCE", "Formula table reference unavailable");
};

export function evaluateTableReference(
  node: TableReference,
  table: TemplateTable,
  range: SectionRange,
  cellAt: (row: number, column: number) => PlannedCell | undefined,
  consume: (count: number) => void
): NumericFormulaValue {
  if (node.op === "count") return checked(boundedAmount(range.rowCount), recordsUnit);
  if (!("field" in node)) return fail();
  const column = range.columns.find((c) => c.field === node.field);
  const total = table.totals.find((t) => t.targetField === node.field);
  if (!column || !total) return fail();
  // The Phase 8 sum has already checked all actual filtered row currencies,
  // nulls and numeric inputs. Reuse its declared unit for the same range only.
  const unit = tableTotalUnit(total);
  if (node.op === "total") {
    if (!range.footer) return fail();
    return checked(boundedAmount(cellAt(range.footer.top, column.column)?.value), unit);
  }
  if (total.operation !== "sum" || !["decimal", "integer"].includes(column.type)) return fail();
  if (node.op === "record") {
    consume(range.rowCount);
    const matches = (range.recordIdentities ?? []).flatMap((identity, index) =>
      identity.companyId === node.companyId &&
      identity.recordId === node.recordId &&
      (node.accountKind === undefined || node.accountKind === identity.accountKind)
        ? [index]
        : []
    );
    if (matches.length !== 1 || !column.data) return fail();
    const index = matches[0];
    return checked(boundedAmount(cellAt(column.data.top + index, column.column)?.value), unit);
  }
  if (!range.rowCount) {
    if (node.op === "sum") return checked(boundedAmount("0"), unit);
    throw new WorksheetLayoutError("FORMULA_VALUE", "Minimum, maximum or average of empty table is undefined");
  }
  if (!column.data) return fail();
  consume(range.rowCount);
  let sum = boundedAmount("0");
  let min: Decimal | undefined;
  let max: Decimal | undefined;
  for (let row = column.data.top; row <= column.data.bottom; row++) {
    const value = boundedAmount(cellAt(row, column.column)?.value);
    sum = sum.plus(value);
    if (min === undefined || value.lt(min)) min = value;
    if (max === undefined || value.gt(max)) max = value;
  }
  if (node.op === "min") return checked(min!, unit);
  if (node.op === "max") return checked(max!, unit);
  if (node.op === "average")
    return checked(sum.div(range.rowCount).toDecimalPlaces(node.scale, Decimal.ROUND_HALF_UP), unit);
  if (node.op === "sum") return checked(sum, unit);
  return fail();
}
