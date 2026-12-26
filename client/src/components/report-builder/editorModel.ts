import type { z } from "zod";
import {
  TEMPLATE_LIMITS,
  templateDefinitionSchema,
  type TemplateDefinition,
  type TemplateSection,
  type TemplateWorksheet,
} from "@shared/reportBuilder/templateDefinition";
import { saveTemplateDraftSchema } from "@shared/reportBuilder/templateCommands";
import { WORKSHEET_LAYOUT_LIMITS as L, type CellRectangle } from "@shared/reportBuilder/worksheetLayout";
import { importReviewReady } from "@shared/reportBuilder/importReview";
import { worksheetFormattingSchema } from "@shared/reportBuilder/worksheetFormatting";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

export type EditorCommand =
  | { kind: "add-sheet"; key: string; name: string }
  | { kind: "rename-sheet"; sheetKey: string; name: string }
  | { kind: "remove-sheet"; sheetKey: string }
  | { kind: "move-sheet"; sheetKey: string; delta: -1 | 1 }
  | { kind: "put-section"; sheetKey: string; section: unknown }
  | { kind: "remove-section"; sheetKey: string; sectionKey: string }
  | { kind: "set-formatting"; sheetKey: string; formatting: unknown }
  | { kind: "replace-bindings"; bindings: unknown }
  | { kind: "complete-import-review" };
export interface EditorHistory {
  readonly past: readonly TemplateDefinition[];
  readonly present: TemplateDefinition;
  readonly future: readonly TemplateDefinition[];
}
export const EDITOR_HISTORY_LIMIT = 16;
/** Parses user input, throwing the first problem as a sentence. ZodError's own message is a JSON dump. */
export function parseOrExplain<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new Error(parsed.error.issues[0]?.message ?? reportBuilderText("report-builder.invalidReportDefinition"));
  return parsed.data;
}
export function checkedDefinition(input: unknown): TemplateDefinition {
  const definition = parseOrExplain(templateDefinitionSchema, input);
  if (new TextEncoder().encode(JSON.stringify(definition)).byteLength > TEMPLATE_LIMITS.bytes)
    throw new Error(reportBuilderText("report-builder.templateExceedsSizeLimit"));
  return definition;
}
export function initEditor(input: unknown): EditorHistory {
  return { past: [], present: checkedDefinition(input), future: [] };
}
function findSheet(definition: TemplateDefinition, key: string): TemplateWorksheet {
  const sheet = definition.worksheets.find((s) => s.key === key);
  if (!sheet) throw new Error(reportBuilderText("report-builder.worksheetUnavailable"));
  return sheet;
}
function requireSection(sheet: TemplateWorksheet, key: string): TemplateSection {
  const section = sheet.sections.find((s) => s.key === key);
  if (!section) throw new Error(reportBuilderText("report-builder.sectionUnavailable"));
  return section;
}
export function newEditorKey(prefix: string, existing: readonly string[]): string {
  let i = 1;
  while (existing.includes(prefix + i)) i++;
  return prefix + i;
}
type SheetCommand = Extract<EditorCommand, { sheetKey: string }>;
function moveSheet(worksheets: TemplateWorksheet[], sheet: TemplateWorksheet, delta: -1 | 1): void {
  const index = worksheets.indexOf(sheet),
    target = index + delta;
  if (target >= 0 && target < worksheets.length) {
    worksheets.splice(index, 1);
    worksheets.splice(target, 0, sheet);
  }
}
function putSection(next: TemplateDefinition, sheet: TemplateWorksheet, raw: unknown): TemplateDefinition {
  // Validate unknown editor input by replacing only the selected section.
  if (!raw || typeof raw !== "object" || !("key" in raw) || typeof raw.key !== "string")
    throw new Error(reportBuilderText("report-builder.sectionKeyRequired"));
  const index = sheet.sections.findIndex((s) => s.key === raw.key);
  const sections: unknown[] = sheet.sections.slice();
  if (index < 0) sections.push(raw);
  else sections[index] = raw;
  return checkedDefinition({
    ...next,
    worksheets: next.worksheets.map((s) => (s.key === sheet.key ? { ...s, sections } : s)),
  });
}
function applySheetCommand(next: TemplateDefinition, command: SheetCommand): TemplateDefinition {
  const sheet = findSheet(next, command.sheetKey);
  switch (command.kind) {
    case "rename-sheet":
      sheet.name = command.name;
      break;
    case "remove-sheet":
      next.worksheets = next.worksheets.filter((s) => s.key !== sheet.key);
      break;
    case "move-sheet":
      moveSheet(next.worksheets, sheet, command.delta);
      break;
    case "put-section":
      return putSection(next, sheet, command.section);
    case "remove-section":
      requireSection(sheet, command.sectionKey);
      // Do not silently rewrite formulas, style samples or dependencies.
      sheet.sections = sheet.sections.filter((s) => s.key !== command.sectionKey);
      break;
    case "set-formatting":
      sheet.formatting = parseOrExplain(worksheetFormattingSchema, command.formatting);
      break;
  }
  return checkedDefinition(next);
}
export function applyEditorCommand(definition: TemplateDefinition, command: EditorCommand): TemplateDefinition {
  const next = structuredClone(definition);
  if (command.kind === "complete-import-review") {
    if (!importReviewReady(next)) throw Error(reportBuilderText("report-builder.reviewEveryWorksheetAnd"));
    return checkedDefinition({ ...next, importReview: "reviewed" });
  }
  if (next.origin === "imported") next.importReview = "pending";
  if (command.kind === "add-sheet") {
    next.worksheets.push({ key: command.key, name: command.name, sections: [] });
    return checkedDefinition(next);
  }
  // Full-schema validation checks every existing reference before accepting.
  if (command.kind === "replace-bindings") return checkedDefinition({ ...next, bindings: command.bindings });
  return applySheetCommand(next, command);
}
export function recordEditorCommand(history: EditorHistory, command: EditorCommand): EditorHistory {
  const next = applyEditorCommand(history.present, command);
  if (JSON.stringify(next) === JSON.stringify(history.present)) return history;
  return { past: [...history.past, history.present].slice(-EDITOR_HISTORY_LIMIT), present: next, future: [] };
}
export function undoEditor(history: EditorHistory): EditorHistory {
  const previous = history.past.at(-1);
  return previous
    ? { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] }
    : history;
}
export function redoEditor(history: EditorHistory): EditorHistory {
  const next = history.future[0];
  return next
    ? {
        past: [...history.past, history.present].slice(-EDITOR_HISTORY_LIMIT),
        present: next,
        future: history.future.slice(1),
      }
    : history;
}
export interface EditorFootprint {
  key: string;
  kind: TemplateSection["kind"];
  bounds: CellRectangle;
  dynamic: boolean;
  conflict: boolean;
  outside: boolean;
}
function sectionWidth(s: TemplateSection): number {
  if (s.kind === "table") return s.columns.length;
  if (s.kind === "financial") return s.financial.columns.length;
  return s.kind === "label" ? s.span : 1;
}
function sectionHeight(s: TemplateSection): number {
  if (s.kind === "table") return 2 + (s.totals.length ? 1 : 0);
  if (s.kind === "financial") return 1 + s.financial.groups.length + (s.financial.grandTotal ? 1 : 0);
  return 1;
}
interface CellOrigin {
  top: number;
  left: number;
}
function placedOrigin(
  anchor: CellOrigin,
  placement: NonNullable<TemplateSection["placement"]>,
  parent: CellRectangle
): CellOrigin {
  return placement.direction === "below"
    ? { top: parent.bottom + placement.gap + 1, left: anchor.left }
    : { top: anchor.top, left: parent.right + placement.gap + 1 };
}
function footprintAt(s: TemplateSection, origin: CellOrigin, dynamic: boolean): EditorFootprint {
  const { top, left } = origin;
  const bounds = { top, left, bottom: top + sectionHeight(s) - 1, right: left + sectionWidth(s) - 1 };
  return {
    key: s.key,
    kind: s.kind,
    bounds,
    dynamic,
    conflict: false,
    outside: bounds.bottom > L.rows || bounds.right > L.columns,
  };
}
/** Minimum structural footprint only, never a financial or generated workbook preview. */
export function editorFootprints(sheet: TemplateWorksheet): EditorFootprint[] {
  const placed = new Map<string, EditorFootprint>();
  const byKey = new Map(sheet.sections.map((s) => [s.key, s]));
  const visiting = new Set<string>();
  const place = (s: TemplateSection): EditorFootprint => {
    const prior = placed.get(s.key);
    if (prior) return prior;
    if (visiting.has(s.key)) throw new Error(reportBuilderText("report-builder.cyclicLayout"));
    visiting.add(s.key);
    let origin: CellOrigin = { top: s.anchor.row, left: s.anchor.column };
    let dynamic = s.kind === "table" || s.kind === "financial";
    if (s.placement) {
      const parent = byKey.get(s.placement.relativeTo);
      if (!parent) throw new Error(reportBuilderText("report-builder.missingLayoutDependency"));
      const p = place(parent);
      dynamic = dynamic || p.dynamic;
      origin = placedOrigin(origin, s.placement, p.bounds);
    }
    const result = footprintAt(s, origin, dynamic);
    placed.set(s.key, result);
    visiting.delete(s.key);
    return result;
  };
  const output = sheet.sections.map(place);
  for (let i = 0; i < output.length; i++)
    for (let j = i + 1; j < output.length; j++) {
      const a = output[i],
        b = output[j],
        x = a.bounds,
        y = b.bounds;
      if (x.top <= y.bottom && x.bottom >= y.top && x.left <= y.right && x.right >= y.left) {
        a.conflict = true;
        b.conflict = true;
      }
    }
  return output;
}
export function buildEditorSave(
  templateId: string,
  expectedLatestVersionId: string,
  sourceArtifactId: string | null,
  definition: TemplateDefinition
) {
  if ((definition.origin === "imported") !== (sourceArtifactId !== null))
    throw new Error(reportBuilderText("report-builder.importedDraftRequiresIts"));
  return saveTemplateDraftSchema.parse({
    templateId,
    expectedLatestVersionId,
    sourceArtifactId,
    definition: checkedDefinition(definition),
  });
}
