import type { FormulaInstruction } from "@shared/reportBuilder/formulaDefinition";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

/** Tracks explicit financial-result references, including through formula dependencies.
 * This guard is intentionally scoped to like metric/period financial references.
 * It is not a general accounting semantic proof for arbitrary formula constants or raw tables.
 */
export function propagateFinancialLineage(
  node: FormulaInstruction,
  values: ReadonlyMap<string, ReadonlySet<string>>
): ReadonlySet<string> {
  const get = (key: string) => values.get(key) ?? new Set<string>();
  if ("input" in node) return get(node.input);
  if (!("left" in node)) return new Set();
  const left = get(node.left);
  const right = get(node.right);
  if ((node.op === "add" || node.op === "subtract") && [...left].some((key) => right.has(key))) {
    throw new WorksheetLayoutError(
      "FINANCIAL_OVERLAP",
      "Formula repeats a financial account metric for the same period"
    );
  }
  // Conservative union for conditional branches; no claim that a branch is always selected.
  if (node.op === "if") return new Set([...get(node.whenTrue), ...get(node.whenFalse)]);
  return new Set([...left, ...right]);
}
