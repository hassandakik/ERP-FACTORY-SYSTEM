import { statementBindingKeys } from "./statementConfig";
import { isLogisticsSource, operationalBindingKeys } from "./operationalConfig";
import type {
  TemplateBinding,
  TemplateDefinition,
  TemplateFinancial,
  TemplateSection,
  TemplateTable,
  TemplateWorksheet,
} from "./templateDefinition";

/**
 * Cross-field checks behind templateDefinitionSchema's superRefine. Each
 * validator reports the exact issue messages, in the exact order, that the
 * schema has always produced; the client UI and tests depend on both.
 */
export type TemplateIssue = (message: string) => void;
type Bindings = readonly TemplateBinding[];
type SectionsByKey = ReadonlyMap<string, TemplateSection>;
type WorksheetFormatting = NonNullable<TemplateWorksheet["formatting"]>;
type FormattingEntry = WorksheetFormatting["overrides"][number] | WorksheetFormatting["rules"][number];
type StatementConfig = NonNullable<TemplateTable["statement"]>;
type OperationalConfig = NonNullable<TemplateTable["operational"]>;
type Columns = readonly { field: string }[];

export function duplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

const bindingSource = (bindings: Bindings, key: string) => bindings.find((b) => b.key === key)?.source;
const hasColumn = (columns: Columns, field: string) => columns.some((c) => c.field === field);

export function validateWorksheet(value: TemplateDefinition, sheet: TemplateWorksheet, issue: TemplateIssue): void {
  if (duplicates(sheet.sections.map((s) => s.key))) issue("Duplicate section");
  if (duplicates(sheet.sections.filter((s) => !s.placement).map((s) => s.anchor.row + ":" + s.anchor.column)))
    issue("Duplicate fixed section anchor");
  const byKey: SectionsByKey = new Map(sheet.sections.map((s) => [s.key, s]));
  if (sheet.formatting) validateWorksheetFormatting(value.origin, sheet.formatting, byKey, issue);
  for (const section of sheet.sections) validatePlacementChain(section, byKey, issue);
  for (const section of sheet.sections) {
    if (section.kind === "financial") validateFinancialSection(value.bindings, section, issue);
    if (section.kind === "table") validateTableSection(value.bindings, section, issue);
  }
}

function validateWorksheetFormatting(
  origin: TemplateDefinition["origin"],
  formatting: WorksheetFormatting,
  byKey: SectionsByKey,
  issue: TemplateIssue
): void {
  if (origin === "blank" && formatting.imported) issue("Native template cannot reference imported styles");
  for (const sample of formatting.imported?.samples ?? []) {
    if (!byKey.has(sample.sectionKey)) issue("Unknown style sample section");
  }
  for (const entry of [...formatting.overrides, ...formatting.rules]) validateFormattingEntry(entry, byKey, issue);
}

function formattingColumns(section: TemplateSection): Columns {
  if (section.kind === "table") return section.columns;
  return section.kind === "financial" ? section.financial.columns : [];
}

function validateFormattingEntry(entry: FormattingEntry, byKey: SectionsByKey, issue: TemplateIssue): void {
  const section = byKey.get(entry.sectionKey);
  if (!section || section.kind === "pending") {
    issue("Unknown formatting section");
    return;
  }
  const columns = formattingColumns(section);
  if (entry.field && !hasColumn(columns, entry.field)) issue("Unknown formatting field");
  if ("conditionField" in entry && !hasColumn(columns, entry.conditionField)) issue("Unknown condition field");
}

function validatePlacementChain(section: TemplateSection, byKey: SectionsByKey, issue: TemplateIssue): void {
  const seen = new Set([section.key]);
  let target = section.placement?.relativeTo;
  while (target) {
    const parent = byKey.get(target);
    if (!parent || seen.has(target)) {
      issue("Missing or cyclic section dependency");
      return;
    }
    seen.add(target);
    target = parent.placement?.relativeTo;
  }
}

function validateFinancialSection(bindings: Bindings, section: TemplateFinancial, issue: TemplateIssue): void {
  if (section.financial.groups.some((g) => bindingSource(bindings, g.bindingKey) !== "account-balances"))
    issue("Financial analysis requires account balance bindings");
  const elimination = section.financial.elimination;
  if (elimination && bindingSource(bindings, elimination.bindingKey) !== "intercompany-links")
    issue("Elimination requires explicit intercompany link binding");
}

function validateTableSection(bindings: Bindings, table: TemplateTable, issue: TemplateIssue): void {
  const keys = new Set(bindings.map((b) => b.key));
  if (!keys.has(table.bindingKey) || duplicates(table.columns.map((c) => c.field)))
    issue("Invalid table binding or duplicate field");
  if (table.statement) validateStatementEnrichment(bindings, table, table.statement, issue);
  if (table.operational) validateOperationalTable(bindings, table, table.operational, issue);
  validateTableTotals(table, issue);
}

function validateStatementEnrichment(
  bindings: Bindings,
  table: TemplateTable,
  config: StatementConfig,
  issue: TemplateIssue
): void {
  const base = bindings.find((b) => b.key === table.bindingKey);
  if (
    base?.source !== "account-statement" ||
    table.operational ||
    duplicates([table.bindingKey, ...statementBindingKeys(config)])
  )
    issue("Invalid statement enrichment binding");
  for (const [key, source] of [
    [config.containerBindingKey, "erp-containers"],
    [config.dueDateBindingKey, "transporter-due-dates"],
  ] as const) {
    if (
      key &&
      !matchesStatementCompany(
        bindings.find((b) => b.key === key),
        source,
        base
      )
    )
      issue("Statement enrichment requires matching company scope");
  }
  if (
    !hasColumn(table.columns, "mappingBasis") ||
    (hasColumn(table.columns, "dueDate") && !hasColumn(table.columns, "dueDateBasis"))
  )
    issue("Statement enrichment requires visible provenance");
}

function matchesStatementCompany(
  binding: TemplateBinding | undefined,
  source: TemplateBinding["source"],
  base: TemplateBinding | undefined
): boolean {
  return (
    !!binding &&
    binding.source === source &&
    binding.companyIds.length === 1 &&
    binding.companyIds[0] === base?.companyIds[0]
  );
}

function validateOperationalTable(
  bindings: Bindings,
  table: TemplateTable,
  config: OperationalConfig,
  issue: TemplateIssue
): void {
  if (duplicates([table.bindingKey, ...operationalBindingKeys(config)])) issue("Duplicate operational binding");
  const cohortKeys = [table.bindingKey, ...config.additionalBindingKeys];
  if (cohortKeys.some((key) => !isLogisticsSource(bindingSource(bindings, key) ?? "")))
    issue("Operational table requires logistics sources");
  if (duplicates(config.deadlineOverrides.map((entry) => entry.transporter.trim().toUpperCase())))
    issue("Duplicate deadline override");
  if (hasColumn(table.columns, "storedAmount") && !hasColumn(table.columns, "amountBasis"))
    issue("Stored container amounts require visible source basis");
  if (config.mode === "duties") validateDutyAllocation(bindings, table, config, issue);
}

function validateDutyAllocation(
  bindings: Bindings,
  table: TemplateTable,
  config: Extract<OperationalConfig, { mode: "duties" }>,
  issue: TemplateIssue
): void {
  const cohorts = [table.bindingKey, ...config.additionalBindingKeys].map((key) => bindings.find((b) => b.key === key));
  if (cohorts.some((b) => !b || b.recordIds || b.companyRecords))
    issue("Duty allocation requires complete unfiltered source cohorts");
  if (
    bindingSource(bindings, config.balanceBindingKey) !== "account-balances" ||
    duplicates(config.agents.map((a) => String(a.companyId))) ||
    !hasColumn(table.columns, "allocationBasis")
  )
    issue("Duty estimates require explicit balance mappings and visible allocation basis");
}

function validateTableTotals(table: TemplateTable, issue: TemplateIssue): void {
  const fields = new Set(table.columns.map((c) => c.field));
  if (duplicates(table.filters.map((f) => f.field))) issue("Duplicate table filter");
  if (duplicates(table.totals.map((t) => t.targetField)) || table.totals.some((t) => !fields.has(t.targetField)))
    issue("Invalid total target");
  if (table.totals.length && table.totals.some((t) => t.targetField === table.columns[0].field))
    issue("First column is reserved for the footer label");
}
