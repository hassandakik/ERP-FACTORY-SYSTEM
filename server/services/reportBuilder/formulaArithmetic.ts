import Decimal from "decimal.js";
import type { FormulaInstruction, FormulaUnit } from "@shared/reportBuilder/formulaDefinition";
import { FORMULA_LIMITS } from "@shared/reportBuilder/formulaDefinition";
import { arithmeticUnit } from "@shared/reportBuilder/formulaUnits";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

const Exact = Decimal.clone({ precision: 150, rounding: Decimal.ROUND_HALF_UP });
export interface NumericFormulaValue {
  amount: Decimal;
  unit: FormulaUnit;
}
export function boundedAmount(raw: unknown): Decimal {
  if (
    (typeof raw !== "string" && typeof raw !== "number") ||
    !/^-?\d+(\.\d+)?$/.test(String(raw)) ||
    String(raw).length > FORMULA_LIMITS.digits
  ) {
    throw new WorksheetLayoutError("FORMULA_VALUE", "Formula requires a bounded numeric value");
  }
  return new Exact(raw);
}
export function checked(amount: Decimal, unit: FormulaUnit): NumericFormulaValue {
  // Check exponent before toFixed to avoid huge intermediate allocations.
  if (
    !amount.isFinite() ||
    Math.abs(amount.e) > FORMULA_LIMITS.digits ||
    amount.toFixed().length > FORMULA_LIMITS.digits
  ) {
    throw new WorksheetLayoutError("FORMULA_LIMIT", "Formula numeric result exceeds supported precision");
  }
  return { amount, unit };
}
export function applyArithmetic(
  node: FormulaInstruction,
  values: ReadonlyMap<string, NumericFormulaValue>
): NumericFormulaValue {
  const get = (key: string) => {
    const v = values.get(key);
    if (!v) throw new WorksheetLayoutError("FORMULA_REFERENCE", "Formula instruction input missing");
    return v;
  };
  const unit = arithmeticUnit(node, new Map([...values].map(([key, value]) => [key, value.unit])));
  if (!unit) throw new WorksheetLayoutError("FORMULA_UNIT", "Incompatible formula units");
  if ("input" in node) {
    const a = get(node.input);
    const amount =
      node.op === "abs"
        ? a.amount.abs()
        : node.op === "negate"
          ? a.amount.neg()
          : a.amount.toDecimalPlaces("scale" in node ? node.scale : 0, Decimal.ROUND_HALF_UP);
    return checked(amount, a.unit);
  }
  if (!("left" in node)) throw new WorksheetLayoutError("FORMULA_REFERENCE", "Unexpected arithmetic instruction");
  const a = get(node.left);
  const b = get(node.right);
  switch (node.op) {
    case "add":
    case "subtract":
      return checked(node.op === "add" ? a.amount.plus(b.amount) : a.amount.minus(b.amount), unit);
    case "multiply":
      return checked(a.amount.times(b.amount), unit);
    case "divide": {
      if (b.amount.isZero()) throw new WorksheetLayoutError("FORMULA_VALUE", "Division by zero");
      return checked(a.amount.div(b.amount).toDecimalPlaces(node.scale, Decimal.ROUND_HALF_UP), unit);
    }
    case "if": {
      const order = a.amount.cmp(b.amount);
      const match =
        node.comparison === "eq"
          ? order === 0
          : node.comparison === "ne"
            ? order !== 0
            : node.comparison === "lt"
              ? order < 0
              : node.comparison === "lte"
                ? order <= 0
                : node.comparison === "gt"
                  ? order > 0
                  : order >= 0;
      return checked(get(match ? node.whenTrue : node.whenFalse).amount, unit);
    }
  }
}
