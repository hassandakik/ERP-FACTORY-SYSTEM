import { FORMULA_LIMITS, formulaReferenceKey, type FormulaInstruction, type FormulaUnit } from "./formulaDefinition";
import type { TemplateSection, TemplateTable, TemplateWorksheet } from "./templateDefinition";
import { arithmeticUnit, equalUnit, recordsUnit, tableTotalUnit } from "./formulaUnits";

type FormulaSection = Extract<TemplateSection, { kind: "formula" }>;
type ReferenceInstruction = Extract<FormulaInstruction, { sheetKey: string }>;
type FinancialInstruction = Extract<ReferenceInstruction, { op: "financial" }>;
type TableInstruction = Exclude<ReferenceInstruction, { op: "formula" } | { op: "financial" }>;

/** Per-formula state while its instructions are checked in order. */
interface FormulaScope {
  readonly sections: ReadonlyMap<string, TemplateSection>;
  readonly issues: Set<string>;
  readonly units: Map<string, FormulaUnit>;
  readonly dependencies: string[];
}

/** Structural graph validation only. Runtime values and units are checked separately. */
export function formulaGraphIssues(worksheets: readonly TemplateWorksheet[]): string[] {
  const issues = new Set<string>();
  const sections = new Map(
    worksheets.flatMap((sheet) =>
      sheet.sections.map((section) => [formulaReferenceKey(sheet.key, section.key), section] as const)
    )
  );
  const formulas = [...sections.entries()].filter(([, s]) => s.kind === "formula");
  if (formulas.length > FORMULA_LIMITS.formulas) issues.add("Formula count exceeds limit");
  let nodes = 0;
  const edges = new Map<string, string[]>();
  for (const [key, section] of formulas) {
    if (section.kind !== "formula") continue;
    nodes += section.formula.instructions.length;
    edges.set(key, formulaDependencies(section, sections, issues));
  }
  if (nodes > FORMULA_LIMITS.nodes) issues.add("Formula instruction budget exceeded");
  addCircularDependencyIssue(edges, issues);
  return [...issues];
}

function formulaDependencies(
  section: FormulaSection,
  sections: ReadonlyMap<string, TemplateSection>,
  issues: Set<string>
): string[] {
  const scope: FormulaScope = { sections, issues, units: new Map(), dependencies: [] };
  for (const node of section.formula.instructions) checkInstruction(node, scope);
  const output = scope.units.get(section.formula.result);
  if (!output || !equalUnit(output, section.formula.unit)) issues.add("Formula output unit mismatch");
  return scope.dependencies;
}

function checkInstruction(node: FormulaInstruction, scope: FormulaScope): void {
  if (node.op === "constant") {
    scope.units.set(node.key, node.unit);
    return;
  }
  if ("sheetKey" in node) {
    checkReference(node, scope);
    return;
  }
  const unit = arithmeticUnit(node, scope.units);
  if (unit) scope.units.set(node.key, unit);
  else scope.issues.add("Incompatible formula instruction units");
}

function checkReference(node: ReferenceInstruction, scope: FormulaScope): void {
  const target = formulaReferenceKey(node.sheetKey, node.sectionKey);
  const referenced = scope.sections.get(target);
  if (node.op === "formula") {
    if (referenced?.kind !== "formula") scope.issues.add("Unknown formula reference");
    else {
      scope.dependencies.push(target);
      scope.units.set(node.key, referenced.formula.unit);
    }
    return;
  }
  if (node.op === "financial") {
    checkFinancialReference(node, referenced, scope);
    return;
  }
  if (referenced?.kind !== "table") {
    scope.issues.add("Unknown formula table reference");
    return;
  }
  checkTableReference(node, referenced, scope);
}

function hasFinancialTarget(node: FinancialInstruction, referenced: TemplateSection | undefined): boolean {
  if (referenced?.kind !== "financial") return false;
  const target = node.target;
  return target.kind === "grand"
    ? !!referenced.financial.grandTotal
    : referenced.financial.groups.some((g) => g.key === target.groupKey);
}

function checkFinancialReference(
  node: FinancialInstruction,
  referenced: TemplateSection | undefined,
  scope: FormulaScope
): void {
  if (!hasFinancialTarget(node, referenced)) scope.issues.add("Unknown financial result reference");
  else scope.units.set(node.key, { kind: "currency", code: "USD" });
}

function checkTableReference(node: TableInstruction, table: TemplateTable, scope: FormulaScope): void {
  if (node.op === "count") scope.units.set(node.key, recordsUnit);
  if (!("field" in node)) return;
  const field = node.field;
  const total = table.totals.find((item) => item.targetField === field);
  if (!table.columns.some((c) => c.field === field) || !total || (node.op !== "total" && total.operation !== "sum")) {
    scope.issues.add("Formula numeric references require a configured compatible table total");
  } else scope.units.set(node.key, tableTotalUnit(total));
}

function addCircularDependencyIssue(edges: ReadonlyMap<string, readonly string[]>, issues: Set<string>): void {
  const visiting = new Set<string>();
  const done = new Set<string>();
  function visit(key: string): void {
    if (visiting.has(key)) {
      issues.add("Circular formula dependency");
      return;
    }
    if (done.has(key)) return;
    visiting.add(key);
    for (const dependency of edges.get(key) ?? []) visit(dependency);
    visiting.delete(key);
    done.add(key);
  }
  for (const key of edges.keys()) visit(key);
}
