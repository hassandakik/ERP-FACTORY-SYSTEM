import { missingImportSamples, validateStyleSampleWidth } from "@shared/reportBuilder/importReview";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { statementBindingKeys, STATEMENT_DERIVED_COLUMNS } from "@shared/reportBuilder/statementConfig";
import { operationalBindingKeys, operationalColumns } from "@shared/reportBuilder/operationalConfig";
import { tableFieldIssues } from "@shared/reportBuilder/layoutFieldValidation";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import { listReportSourceDescriptors } from "./sourceEngine";
import { expectedFinancialMembers } from "./financialAnalysisEngine";
import { accountIdentityKey } from "@shared/reportBuilder/dataSources";

export interface TemplateReadinessIssue {
  code: string;
  sheetKey?: string;
  sectionKey?: string;
  bindingKey?: string;
}

export function templateReadinessIssues(definition: TemplateDefinition): TemplateReadinessIssue[] {
  const issues: TemplateReadinessIssue[] = [];
  if (!definition.worksheets.length) issues.push({ code: "NO_WORKSHEETS" });
  if (definition.importReview === "pending") issues.push({ code: "IMPORT_REVIEW_REQUIRED" });
  const descriptors = new Map(listReportSourceDescriptors().map((d) => [d.id, d.columns]));
  const bindings = new Map(definition.bindings.map((b) => [b.key, b]));
  const used = new Set<string>();
  for (const sheet of definition.worksheets) {
    if (definition.origin === "imported") {
      const imported = sheet.formatting?.imported;
      if (
        !imported ||
        missingImportSamples(sheet).length ||
        sheet.sections.some((s) => {
          const sample = imported.samples.find((v) => v.sectionKey === s.key);
          const width =
            s.kind === "table"
              ? s.columns.length
              : s.kind === "financial"
                ? s.financial.columns.length
                : s.kind === "label"
                  ? s.span
                  : 1;
          return !sample || !validateStyleSampleWidth(sample, width);
        })
      ) {
        issues.push({ code: "IMPORTED_STYLE_MAPPING_REQUIRED", sheetKey: sheet.key });
      }
    }
    if (!sheet.sections.length) issues.push({ code: "EMPTY_WORKSHEET", sheetKey: sheet.key });
    for (const section of sheet.sections) {
      const location = { sheetKey: sheet.key, sectionKey: section.key };
      if (section.kind === "pending") issues.push({ code: "UNMAPPED_SECTION", ...location });
      const width =
        section.kind === "table"
          ? section.columns.length
          : section.kind === "financial"
            ? section.financial.columns.length
            : section.kind === "label"
              ? section.span
              : 1;
      if (
        ((!section.placement || section.placement.direction !== "right") &&
          section.anchor.column + width - 1 > L.columns) ||
        ((!section.placement || section.placement.direction !== "below") &&
          section.anchor.row +
            (section.kind === "table"
              ? 1 + (section.totals.length ? 1 : 0)
              : section.kind === "financial"
                ? section.financial.groups.length + (section.financial.grandTotal ? 1 : 0)
                : 0) >
            L.rows)
      ) {
        issues.push({ code: "SECTION_OUTSIDE_WORKSHEET", ...location });
      }
      if (section.kind === "financial") {
        if (section.financial.elimination) {
          const key = section.financial.elimination.bindingKey;
          used.add(key);
          if (bindings.get(key)?.source !== "intercompany-links")
            issues.push({ code: "INVALID_ELIMINATION_BINDING", ...location, bindingKey: key });
        }
        const selected = new Set<string>();
        let overlap = false;
        for (const group of section.financial.groups) {
          used.add(group.bindingKey);
          const binding = bindings.get(group.bindingKey);
          if (!binding || binding.source !== "account-balances") {
            issues.push({ code: "INVALID_FINANCIAL_BINDING", ...location, bindingKey: group.bindingKey });
            continue;
          }
          for (const account of expectedFinancialMembers(binding)) {
            const key = accountIdentityKey(account);
            if (selected.has(key)) overlap = true;
            selected.add(key);
          }
        }
        if (overlap) issues.push({ code: "FINANCIAL_GROUP_OVERLAP", ...location });
        continue;
      }
      if (section.kind !== "table") continue;
      used.add(section.bindingKey);
      const binding = bindings.get(section.bindingKey);
      const baseFields = binding && descriptors.get(binding.source);
      if (section.operational) for (const key of operationalBindingKeys(section.operational)) used.add(key);
      if (section.statement) for (const key of statementBindingKeys(section.statement)) used.add(key);
      const fields =
        baseFields &&
        (section.operational
          ? [...baseFields, ...operationalColumns(section.operational)]
          : section.statement
            ? [...baseFields, ...STATEMENT_DERIVED_COLUMNS]
            : baseFields);
      if (
        binding?.source === "account-fx-closing" &&
        section.columns.some((c) => c.field === "closing") &&
        !["currency", "valuationMode", "valuationDate"].every((field) => section.columns.some((c) => c.field === field))
      ) {
        issues.push({ code: "FX_BASIS_LABELS_REQUIRED", ...location, bindingKey: section.bindingKey });
      }
      if (
        binding?.source === "account-statement" &&
        (section.filters.length ||
          !["rowKind", "runningBalance", "currency"].every((field) => section.columns.some((c) => c.field === field)) ||
          section.totals.some(
            (t) =>
              t.operation !== "sum" ||
              !["debit", "credit"].includes(t.targetField) ||
              t.unit.kind !== "currency" ||
              t.unit.code !== "USD" ||
              t.unit.currencyField !== "currency"
          ))
      ) {
        issues.push({ code: "STATEMENT_LAYOUT_INVALID", ...location, bindingKey: section.bindingKey });
      }
      if (
        binding?.source === "manual-inputs" &&
        section.columns.some((c) => c.field === "amount") &&
        !["inputKey", "kind", "currency", "unit", "revision"].every((field) =>
          section.columns.some((c) => c.field === field)
        )
      ) {
        issues.push({ code: "MANUAL_INPUT_BASIS_REQUIRED", ...location, bindingKey: section.bindingKey });
      }
      for (const code of fields ? tableFieldIssues(section, fields) : ["UNKNOWN_SOURCE_FIELD"]) {
        issues.push({ code, ...location, bindingKey: section.bindingKey });
      }
    }
  }
  for (const b of definition.bindings) {
    if (!used.has(b.key)) issues.push({ code: "UNUSED_BINDING", bindingKey: b.key });
  }
  return issues;
}
