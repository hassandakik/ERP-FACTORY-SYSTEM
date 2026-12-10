import {
  missingImportSamples,
  templateSectionWidth,
  validateStyleSampleWidth,
} from "@shared/reportBuilder/importReview";
import type { TemplateDefinition, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { listReportSourceDescriptors } from "../source-engine/sourceEngine";
import { checkSectionReadiness, type ReadinessScope } from "./templateSectionReadiness";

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
  const scope: ReadinessScope = {
    descriptors: new Map(listReportSourceDescriptors().map((d) => [d.id, d.columns])),
    bindings: new Map(definition.bindings.map((b) => [b.key, b])),
    used: new Set<string>(),
    issues,
  };
  for (const sheet of definition.worksheets) {
    if (definition.origin === "imported" && !importedStylesMapped(sheet))
      issues.push({ code: "IMPORTED_STYLE_MAPPING_REQUIRED", sheetKey: sheet.key });
    if (!sheet.sections.length) issues.push({ code: "EMPTY_WORKSHEET", sheetKey: sheet.key });
    for (const section of sheet.sections) checkSectionReadiness(sheet.key, section, scope);
  }
  for (const b of definition.bindings) {
    if (!scope.used.has(b.key)) issues.push({ code: "UNUSED_BINDING", bindingKey: b.key });
  }
  return issues;
}

/** Every section of an imported sheet has a style sample of the section's exact width. */
function importedStylesMapped(sheet: TemplateWorksheet): boolean {
  const imported = sheet.formatting?.imported;
  if (!imported || missingImportSamples(sheet).length) return false;
  return sheet.sections.every((s) => {
    const sample = imported.samples.find((v) => v.sectionKey === s.key);
    return !!sample && validateStyleSampleWidth(sample, templateSectionWidth(s));
  });
}
