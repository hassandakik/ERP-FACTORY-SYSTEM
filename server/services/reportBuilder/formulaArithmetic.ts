import Decimal from "decimal.js";
import type { FormulaInstruction, FormulaUnit } from "@shared/reportBuilder/formulaDefinition";
import { FORMULA_LIMITS } from "@shared/reportBuilder/formulaDefinition";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

const Exact = Decimal.clone({ precision: 150, rounding: Decimal.ROUND_HALF_UP });
export interface NumericFormulaValue { amount: Decimal; unit: FormulaUnit }
export const scalarUnit: FormulaUnit = { kind: "scalar" };
export const recordsUnit: FormulaUnit = { kind: "quantity", label: "records" };

export function equalUnit(a: FormulaUnit, b: FormulaUnit): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "currency") return b.kind === "currency" && a.code === b.code;
  if (a.kind === "quantity") return b.kind === "quantity" && a.label === b.label;
  return true;
}
export function boundedAmount(raw: unknown): Decimal {
  if ((typeof raw !== "string" && typeof raw !== "number") || !/^-?\d+(\.\d+)?$/.test(String(raw)) ||
      String(raw).length > FORMULA_LIMITS.digits) {
    throw new WorksheetLayoutError("FORMULA_VALUE", "Formula requires a bounded numeric value");
  }
  return new Exact(raw);
}
export function checked(amount: Decimal, unit: FormulaUnit): NumericFormulaValue {
  // Check exponent before toFixed to avoid huge intermediate allocations.
  if (!amount.isFinite() || Math.abs(amount.e) > FORMULA_LIMITS.digits ||
      amount.toFixed().length > FORMULA_LIMITS.digits) {
    throw new WorksheetLayoutError("FORMULA_LIMIT", "Formula numeric result exceeds supported precision");
  }
  return { amount, unit };
}
function requireSame(a: FormulaUnit, b: FormulaUnit): void {
  if (!equalUnit(a, b)) throw new WorksheetLayoutError("FORMULA_UNIT", "Incompatible formula units");
}
export function applyArithmetic(node: FormulaInstruction, values: ReadonlyMap<string, NumericFormulaValue>): NumericFormulaValue {
  const get = (key: string) => {
    const v = values.get(key);
    if (!v) throw new WorksheetLayoutError("FORMULA_REFERENCE", "Formula instruction input missing");
    return v;
  };
  if ("input" in node) {
    const a = get(node.input);
    const amount = node.op === "abs" ? a.amount.abs() : node.op === "negate" ? a.amount.neg() :
      a.amount.toDecimalPlaces(node.scale, Decimal.ROUND_HALF_UP);
    return checked(amount, a.unit);
  }
  if (!("left" in node)) throw new WorksheetLayoutError("FORMULA_REFERENCE", "Unexpected arithmetic instruction");
  const a = get(node.left);
  const b = get(node.right);
  switch (node.op) {
    case "add": case "subtract":
      requireSame(a.unit, b.unit);
      return checked(node.op === "add" ? a.amount.plus(b.amount) : a.amount.minus(b.amount), a.unit);
    case "multiply":
      if (a.unit.kind !== "scalar" && b.unit.kind !== "scalar") {
        throw new WorksheetLayoutError("FORMULA_UNIT", "Multiplication requires a scalar operand");
      }
      return checked(a.amount.times(b.amount), a.unit.kind === "scalar" ? b.unit : a.unit);
    case "divide": {
      if (b.amount.isZero()) throw new WorksheetLayoutError("FORMULA_VALUE", "Division by zero");
      if (b.unit.kind !== "scalar") requireSame(a.unit, b.unit);
      const unit = b.unit.kind === "scalar" ? a.unit : scalarUnit;
      return checked(a.amount.div(b.amount).toDecimalPlaces(node.scale, Decimal.ROUND_HALF_UP), unit);
    }
  }
}
