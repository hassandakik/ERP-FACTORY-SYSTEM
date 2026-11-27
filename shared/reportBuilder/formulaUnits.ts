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

type BinaryInstruction = Extract<FormulaInstruction, { left: string }>;
type ConditionalInstruction = Extract<FormulaInstruction, { op: "if" }>;

const sameUnit = (a: FormulaUnit, b: FormulaUnit) => (equalUnit(a, b) ? a : undefined);

function productUnit(a: FormulaUnit, b: FormulaUnit): FormulaUnit | undefined {
  if (a.kind === "scalar") return b;
  return b.kind === "scalar" ? a : undefined;
}

function quotientUnit(a: FormulaUnit, b: FormulaUnit): FormulaUnit | undefined {
  if (b.kind === "scalar") return a;
  return equalUnit(a, b) ? scalarUnit : undefined;
}

function conditionalUnit(
  node: ConditionalInstruction,
  a: FormulaUnit,
  b: FormulaUnit,
  units: ReadonlyMap<string, FormulaUnit>
): FormulaUnit | undefined {
  const yes = units.get(node.whenTrue);
  const no = units.get(node.whenFalse);
  return equalUnit(a, b) && yes && no && equalUnit(yes, no) ? yes : undefined;
}

function binaryUnit(
  node: BinaryInstruction,
  a: FormulaUnit,
  b: FormulaUnit,
  units: ReadonlyMap<string, FormulaUnit>
): FormulaUnit | undefined {
  switch (node.op) {
    case "add":
    case "subtract":
      return sameUnit(a, b);
    case "multiply":
      return productUnit(a, b);
    case "divide":
      return quotientUnit(a, b);
    case "if":
      return conditionalUnit(node, a, b, units);
  }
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
  return binaryUnit(node, a, b, units);
}
