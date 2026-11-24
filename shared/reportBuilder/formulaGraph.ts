import { FORMULA_LIMITS, formulaReferenceKey, type FormulaInstruction } from "./formulaDefinition";
import type { TemplateWorksheet } from "./templateDefinition";

/** Structural graph validation only. Runtime values and units are checked separately. */
export function formulaGraphIssues(worksheets: readonly TemplateWorksheet[]): string[] {
  const issues = new Set<string>();
  const sections = new Map(worksheets.flatMap((sheet) =>
    sheet.sections.map((section) => [formulaReferenceKey(sheet.key, section.key), section] as const)));
  const formulas = [...sections.entries()].filter(([, s]) => s.kind === "formula");
  if (formulas.length > FORMULA_LIMITS.formulas) issues.add("Formula count exceeds limit");
  let nodes = 0;
  const edges = new Map<string, string[]>();
  for (const [key, section] of formulas) {
    if (section.kind !== "formula") continue;
    nodes += section.formula.instructions.length;
    const dependencies: string[] = [];
    for (const node of section.formula.instructions) {
      if (!("sheetKey" in node)) continue;
      const target = formulaReferenceKey(node.sheetKey, node.sectionKey);
      const referenced = sections.get(target);
      if (node.op === "formula") {
        if (referenced?.kind !== "formula") issues.add("Unknown formula reference");
        else dependencies.push(target);
        continue;
      }
      if (referenced?.kind !== "table") { issues.add("Unknown formula table reference"); continue; }
      if ("field" in node) {
        const field = node.field;
        const total = referenced.totals.find((item) => item.targetField === field);
        if (!referenced.columns.some((c) => c.field === field) || !total ||
            (node.op !== "total" && total.operation !== "sum")) {
          issues.add("Formula numeric references require a configured compatible table total");
        }
      }
    }
    edges.set(key, dependencies);
  }
  if (nodes > FORMULA_LIMITS.nodes) issues.add("Formula instruction budget exceeded");
  const visiting = new Set<string>();
  const done = new Set<string>();
  function visit(key: string): void {
    if (visiting.has(key)) { issues.add("Circular formula dependency"); return; }
    if (done.has(key)) return;
    visiting.add(key);
    for (const dependency of edges.get(key) ?? []) visit(dependency);
    visiting.delete(key);
    done.add(key);
  }
  for (const key of edges.keys()) visit(key);
  return [...issues];
}
