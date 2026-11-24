import type { TemplateDefinition, TemplateSection, TemplateWorksheet } from "./templateDefinition";
import type { ImportedStyleSample } from "./worksheetFormatting";
/** Columns a section occupies on the worksheet (and in its imported style sample). */
export function templateSectionWidth(s: TemplateSection): number {
  if (s.kind === "table") return s.columns.length;
  if (s.kind === "financial") return s.financial.columns.length;
  return s.kind === "label" ? s.span : 1;
}
function needsFooterSample(s: TemplateSection): boolean {
  return (s.kind === "table" && s.totals.length > 0) || (s.kind === "financial" && s.financial.grandTotal);
}
function sampleRowsIncomplete(s: TemplateSection, sample: ImportedStyleSample): boolean {
  if (s.kind === "label" || s.kind === "formula") return !sample.labelRow;
  return !sample.headerRow || !sample.detailRows?.length || (needsFooterSample(s) && !sample.footerRow);
}
export function missingImportSamples(sheet: TemplateWorksheet): string[] {
  const style = sheet.formatting?.imported;
  return sheet.sections
    .filter((s) => {
      if (s.kind === "pending") return true;
      const sample = style?.samples.find((v) => v.sectionKey === s.key);
      if (!sample || !validateStyleSampleWidth(sample, templateSectionWidth(s))) return true;
      return sampleRowsIncomplete(s, sample);
    })
    .map((s) => s.key);
}
export function importReviewReady(definition: TemplateDefinition): boolean {
  return (
    definition.origin === "imported" &&
    definition.worksheets.length > 0 &&
    definition.worksheets.every(
      (sheet) =>
        sheet.sections.length > 0 &&
        sheet.formatting?.imported?.reviewedOmissions === true &&
        !missingImportSamples(sheet).length
    )
  );
}
export function validateStyleSampleWidth(sample: ImportedStyleSample, width: number): boolean {
  return sample.sourceColumns ? sample.sourceColumns.length === width : sample.sourceColumn + width - 1 <= 512;
}
