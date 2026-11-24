import type { FormulaInstruction, FormulaUnit } from "./formulaDefinition";
import type { TemplateTable } from "./templateDefinition";

export const scalarUnit: FormulaUnit = { kind: "scalar" };
export const recordsUnit: FormulaUnit = { kind: "quantity", label: "records" };

export function equalUnit(a: FormulaUnit, b: FormulaUnit): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "currency") return b.kind === "currency" && a.code === b.code;
  if (a.kind === "quantity") return b.kind === "quantity" && a.label === b.label;
  return true;
}
export function tableTotalUnit(total: TemplateTable["totals"][number]): FormulaUnit {
  if (total.operation === "count") return recordsUnit;
  return total.unit.kind === "currency"
    ? { kind: "currency", code: total.unit.code }
    : { kind: "quantity", label: total.unit.label };
}

/** Static dimensional inference; the arithmetic engine repeats these checks. */
export function arithmeticUnit(
  node: FormulaInstruction,
  units: ReadonlyMap<string, FormulaUnit>
): FormulaUnit | undefined {
  if ("input" in node) return units.get(node.input);
  if (!("left" in node)) return undefined;
  const a = units.get(node.left);
  const b = units.get(node.right);
  if (!a || !b) return undefined;
  switch (node.op) {
    case "add":
    case "subtract":
      return equalUnit(a, b) ? a : undefined;
    case "multiply":
      return a.kind === "scalar" ? b : b.kind === "scalar" ? a : undefined;
    case "divide":
      return b.kind === "scalar" ? a : equalUnit(a, b) ? scalarUnit : undefined;
    case "if": {
      const yes = units.get(node.whenTrue);
      const no = units.get(node.whenFalse);
      return equalUnit(a, b) && yes && no && equalUnit(yes, no) ? yes : undefined;
    }
  }
}
