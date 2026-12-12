import { templateSectionWidth } from "@shared/reportBuilder/importReview";
import type {
  TemplateBinding,
  TemplateFinancial,
  TemplateSection,
  TemplateTable,
} from "@shared/reportBuilder/templateDefinition";
import { statementBindingKeys, STATEMENT_DERIVED_COLUMNS } from "@shared/reportBuilder/statementConfig";
import { operationalBindingKeys, operationalColumns } from "@shared/reportBuilder/operationalConfig";
import { tableFieldIssues } from "@shared/reportBuilder/layoutFieldValidation";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import { accountIdentityKey, type ReportSourceColumn } from "@shared/reportBuilder/dataSources";
import { expectedFinancialMembers } from "./financialAnalysisEngine";
import type { TemplateReadinessIssue } from "./templateValidation";

/** Shared state while templateReadinessIssues walks every section in order. */
export interface ReadinessScope {
  readonly descriptors: ReadonlyMap<string, readonly ReportSourceColumn[]>;
  readonly bindings: ReadonlyMap<string, TemplateBinding>;
  readonly used: Set<string>;
  readonly issues: TemplateReadinessIssue[];
}
interface SectionLocation {
  readonly sheetKey: string;
  readonly sectionKey: string;
}
type TableTotal = TemplateTable["totals"][number];

const FX_BASIS_FIELDS = ["currency", "valuationMode", "valuationDate"];
const STATEMENT_REQUIRED_FIELDS = ["rowKind", "runningBalance", "currency"];
const STATEMENT_TOTAL_FIELDS = ["debit", "credit"];
const MANUAL_INPUT_BASIS_FIELDS = ["inputKey", "kind", "currency", "unit", "revision"];

export function checkSectionReadiness(sheetKey: string, section: TemplateSection, scope: ReadinessScope): void {
  const location: SectionLocation = { sheetKey, sectionKey: section.key };
  if (section.kind === "pending") scope.issues.push({ code: "UNMAPPED_SECTION", ...location });
  if (sectionOutsideWorksheet(section)) scope.issues.push({ code: "SECTION_OUTSIDE_WORKSHEET", ...location });
  if (section.kind === "financial") checkFinancialReadiness(section, location, scope);
  else if (section.kind === "table") checkTableReadiness(section, location, scope);
}

function sectionRowExtent(section: TemplateSection): number {
  if (section.kind === "table") return 1 + (section.totals.length ? 1 : 0);
  if (section.kind === "financial") return section.financial.groups.length + (section.financial.grandTotal ? 1 : 0);
  return 0;
}

function sectionOutsideWorksheet(section: TemplateSection): boolean {
  const width = templateSectionWidth(section);
  const direction = section.placement?.direction;
  return (
    (direction !== "right" && section.anchor.column + width - 1 > L.columns) ||
    (direction !== "below" && section.anchor.row + sectionRowExtent(section) > L.rows)
  );
}

function checkFinancialReadiness(section: TemplateFinancial, location: SectionLocation, scope: ReadinessScope): void {
  const elimination = section.financial.elimination;
  if (elimination) {
    const key = elimination.bindingKey;
    scope.used.add(key);
    if (scope.bindings.get(key)?.source !== "intercompany-links")
      scope.issues.push({ code: "INVALID_ELIMINATION_BINDING", ...location, bindingKey: key });
  }
  if (financialGroupsOverlap(section, location, scope))
    scope.issues.push({ code: "FINANCIAL_GROUP_OVERLAP", ...location });
}

/** Reports invalid group bindings as it goes and returns whether any account sits in two groups. */
function financialGroupsOverlap(section: TemplateFinancial, location: SectionLocation, scope: ReadinessScope): boolean {
  const selected = new Set<string>();
  let overlap = false;
  for (const group of section.financial.groups) {
    scope.used.add(group.bindingKey);
    const binding = scope.bindings.get(group.bindingKey);
    if (!binding || binding.source !== "account-balances") {
      scope.issues.push({ code: "INVALID_FINANCIAL_BINDING", ...location, bindingKey: group.bindingKey });
      continue;
    }
    for (const account of expectedFinancialMembers(binding)) {
      const key = accountIdentityKey(account);
      if (selected.has(key)) overlap = true;
      selected.add(key);
    }
  }
  return overlap;
}

function checkTableReadiness(section: TemplateTable, location: SectionLocation, scope: ReadinessScope): void {
  scope.used.add(section.bindingKey);
  const binding = scope.bindings.get(section.bindingKey);
  const baseFields = binding && scope.descriptors.get(binding.source);
  if (section.operational) for (const key of operationalBindingKeys(section.operational)) scope.used.add(key);
  if (section.statement) for (const key of statementBindingKeys(section.statement)) scope.used.add(key);
  const fields = tableSourceFields(section, baseFields);
  const located = { ...location, bindingKey: section.bindingKey };
  for (const code of tableLayoutIssueCodes(section, binding?.source)) scope.issues.push({ code, ...located });
  for (const code of fields ? tableFieldIssues(section, fields) : ["UNKNOWN_SOURCE_FIELD"]) {
    scope.issues.push({ code, ...located });
  }
}

function tableSourceFields(
  section: TemplateTable,
  baseFields: readonly ReportSourceColumn[] | undefined
): readonly ReportSourceColumn[] | undefined {
  if (!baseFields) return baseFields;
  if (section.operational) return [...baseFields, ...operationalColumns(section.operational)];
  return section.statement ? [...baseFields, ...STATEMENT_DERIVED_COLUMNS] : baseFields;
}

const hasColumn = (section: TemplateTable, field: string) => section.columns.some((c) => c.field === field);
const hasColumns = (section: TemplateTable, fields: readonly string[]) =>
  fields.every((field) => hasColumn(section, field));

function tableLayoutIssueCodes(section: TemplateTable, source: TemplateBinding["source"] | undefined): string[] {
  const codes: string[] = [];
  if (source === "account-fx-closing" && hasColumn(section, "closing") && !hasColumns(section, FX_BASIS_FIELDS))
    codes.push("FX_BASIS_LABELS_REQUIRED");
  if (source === "account-statement" && statementLayoutInvalid(section)) codes.push("STATEMENT_LAYOUT_INVALID");
  if (source === "manual-inputs" && hasColumn(section, "amount") && !hasColumns(section, MANUAL_INPUT_BASIS_FIELDS))
    codes.push("MANUAL_INPUT_BASIS_REQUIRED");
  return codes;
}

function statementLayoutInvalid(section: TemplateTable): boolean {
  return (
    !!section.filters.length ||
    !hasColumns(section, STATEMENT_REQUIRED_FIELDS) ||
    section.totals.some(invalidStatementTotal)
  );
}

function invalidStatementTotal(total: TableTotal): boolean {
  return (
    total.operation !== "sum" ||
    !STATEMENT_TOTAL_FIELDS.includes(total.targetField) ||
    total.unit.kind !== "currency" ||
    total.unit.code !== "USD" ||
    total.unit.currencyField !== "currency"
  );
}
