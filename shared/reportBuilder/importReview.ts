import type { TemplateDefinition, TemplateWorksheet } from "./templateDefinition";
import type { ImportedStyleSample } from "./worksheetFormatting";
export function missingImportSamples(sheet: TemplateWorksheet): string[] {
  const style = sheet.formatting?.imported;
  return sheet.sections
    .filter((s) => {
      if (s.kind === "pending") return true;
      const sample = style?.samples.find((v) => v.sectionKey === s.key);
      const width =
        s.kind === "table"
          ? s.columns.length
          : s.kind === "financial"
            ? s.financial.columns.length
            : s.kind === "label"
              ? s.span
              : 1;
      if (!sample || !validateStyleSampleWidth(sample, width)) return true;
      if (s.kind === "label" || s.kind === "formula") return !sample.labelRow;
      return (
        !sample.headerRow ||
        !sample.detailRows?.length ||
        (((s.kind === "table" && s.totals.length > 0) || (s.kind === "financial" && s.financial.grandTotal)) &&
          !sample.footerRow)
      );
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
