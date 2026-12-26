import type { TemplateSection, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { worksheetFormattingSchema, type ImportedStyleSample } from "@shared/reportBuilder/worksheetFormatting";
import { validateStyleSampleWidth } from "@shared/reportBuilder/importReview";
import { parseOrExplain } from "./editorModel";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

/** Raw text inputs of the original-Excel style sample form. */
export interface StyleSampleDraft {
  sourceSheet: string;
  sourceColumn: string;
  columns: string;
  label: string;
  header: string;
  detail: string;
  footer: string;
  empty: string;
  flatten: boolean;
  defaults: boolean;
}

type ImportedFormatting = NonNullable<NonNullable<TemplateWorksheet["formatting"]>["imported"]>;
type MappedSection = Exclude<TemplateSection, { kind: "pending" }>;

const text = (value: number | undefined) => String(value ?? "");

export function initialStyleSampleDraft(sheet: TemplateWorksheet, sectionKey: string | null): StyleSampleDraft {
  const current = sheet.formatting?.imported;
  const prior = current?.samples.find((s) => s.sectionKey === sectionKey);
  return {
    sourceSheet: current?.sourceSheet ?? sheet.name,
    sourceColumn: String(prior?.sourceColumn ?? 1),
    columns: prior?.sourceColumns?.join(",") ?? "",
    label: text(prior?.labelRow),
    header: text(prior?.headerRow),
    detail: prior?.detailRows?.join(",") ?? "",
    footer: text(prior?.footerRow),
    empty: text(prior?.emptyRow),
    flatten: prior?.flattenSourceMerges ?? false,
    defaults: prior?.allowDefaultStyle ?? false,
  };
}

export function isGridSection(section: TemplateSection | undefined) {
  return section?.kind === "table" || section?.kind === "financial";
}

export function sectionOutputWidth(section: TemplateSection | undefined) {
  if (section?.kind === "table") return section.columns.length;
  if (section?.kind === "financial") return section.financial.columns.length;
  return section?.kind === "label" ? section.span : 1;
}

const row = (value: string) => (value.trim() ? Number(value) : undefined);

function gridRows(draft: StyleSampleDraft) {
  return {
    labelRow: undefined,
    headerRow: row(draft.header),
    detailRows: draft.detail.trim() ? draft.detail.split(",").map(Number) : undefined,
    footerRow: row(draft.footer),
    emptyRow: row(draft.empty),
  };
}

function labelRows(draft: StyleSampleDraft) {
  return {
    labelRow: row(draft.label),
    headerRow: undefined,
    detailRows: undefined,
    footerRow: undefined,
    emptyRow: undefined,
  };
}

function buildStyleSample(sectionKey: string, draft: StyleSampleDraft, grid: boolean): ImportedStyleSample {
  return {
    sectionKey,
    sourceColumn: Number(draft.sourceColumn),
    ...(draft.columns.trim() ? { sourceColumns: draft.columns.split(",").map(Number) } : {}),
    ...(grid ? gridRows(draft) : labelRows(draft)),
    flattenSourceMerges: draft.flatten,
    allowDefaultStyle: draft.defaults,
  };
}

function sectionHasTotals(section: MappedSection) {
  return (
    (section.kind === "table" && section.totals.length) ||
    (section.kind === "financial" && section.financial.grandTotal)
  );
}

function requiredRowsMissing(section: MappedSection, sample: ImportedStyleSample, grid: boolean) {
  if (!grid) return !sample.labelRow;
  return !sample.headerRow || !sample.detailRows?.length || (sectionHasTotals(section) && !sample.footerRow);
}

interface ImportedFormattingInput {
  sheet: TemplateWorksheet;
  section: MappedSection;
  draft: StyleSampleDraft;
}

/** Validates the reviewed sample (width, required rows, source-sheet consistency) and returns the new formatting. */
export function buildImportedFormatting({ sheet, section, draft }: ImportedFormattingInput) {
  const current: ImportedFormatting | undefined = sheet.formatting?.imported;
  const grid = isGridSection(section);
  const sample = buildStyleSample(section.key, draft, grid);
  if (!validateStyleSampleWidth(sample, sectionOutputWidth(section)))
    throw Error(reportBuilderText("report-builder.sourceColumnMappingMust"));
  if (requiredRowsMissing(section, sample, grid))
    throw Error(reportBuilderText("report-builder.completeTheRequiredSample"));
  if (current && current.sourceSheet !== draft.sourceSheet && current.samples.some((s) => s.sectionKey !== section.key))
    throw Error(reportBuilderText("report-builder.changingTheSourceSheet"));
  return parseOrExplain(worksheetFormattingSchema, {
    ...sheet.formatting,
    imported: {
      sourceSheet: draft.sourceSheet,
      reviewedOmissions: true,
      preserveSheetSettings: current?.preserveSheetSettings ?? true,
      samples: [...(current?.samples ?? []).filter((s) => s.sectionKey !== section.key), sample],
    },
  });
}
