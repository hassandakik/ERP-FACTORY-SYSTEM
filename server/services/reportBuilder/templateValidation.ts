import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { listReportSourceDescriptors } from "./sourceEngine";

export interface TemplateReadinessIssue { code: string; sheetKey?: string; sectionKey?: string; bindingKey?: string }

export function templateReadinessIssues(definition: TemplateDefinition): TemplateReadinessIssue[] {
  const issues: TemplateReadinessIssue[] = [];
  if (!definition.worksheets.length) issues.push({ code: "NO_WORKSHEETS" });
  if (definition.importReview === "pending") issues.push({ code: "IMPORT_REVIEW_REQUIRED" });
  const descriptors = new Map(listReportSourceDescriptors().map((d) => [d.id, new Set(d.columns.map((c) => c.key))]));
  const bindings = new Map(definition.bindings.map((b) => [b.key, b]));
  const used = new Set<string>();
  for (const sheet of definition.worksheets) {
    if (!sheet.sections.length) issues.push({ code: "EMPTY_WORKSHEET", sheetKey: sheet.key });
    for (const section of sheet.sections) {
      const location = { sheetKey: sheet.key, sectionKey: section.key };
      if (section.kind === "pending") issues.push({ code: "UNMAPPED_SECTION", ...location });
      if (section.kind !== "table") continue;
      used.add(section.bindingKey);
      const binding = bindings.get(section.bindingKey);
      const fields = binding && descriptors.get(binding.source);
      if (!fields || section.columns.some((column) => !fields.has(column.field))) {
        issues.push({ code: "UNKNOWN_SOURCE_FIELD", ...location, bindingKey: section.bindingKey });
      }
      if (section.anchor.column + section.columns.length - 1 > 16384 || section.anchor.row === 1048576) {
        issues.push({ code: "TABLE_OUTSIDE_WORKSHEET", ...location });
      }
    }
  }
  for (const b of definition.bindings) {
    if (!used.has(b.key)) issues.push({ code: "UNUSED_BINDING", bindingKey: b.key });
  }
  return issues;
}
