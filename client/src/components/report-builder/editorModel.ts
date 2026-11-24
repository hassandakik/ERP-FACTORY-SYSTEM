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
export function checkedDefinition(input: unknown): TemplateDefinition {
  const parsed = templateDefinitionSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid report definition");
  if (new TextEncoder().encode(JSON.stringify(parsed.data)).byteLength > TEMPLATE_LIMITS.bytes)
    throw new Error("Template exceeds size limit");
  return parsed.data;
}
export function initEditor(input: unknown): EditorHistory {
  return { past: [], present: checkedDefinition(input), future: [] };
}
function findSheet(definition: TemplateDefinition, key: string): TemplateWorksheet {
  const sheet = definition.worksheets.find((s) => s.key === key);
  if (!sheet) throw new Error("Worksheet unavailable");
  return sheet;
}
function requireSection(sheet: TemplateWorksheet, key: string): TemplateSection {
  const section = sheet.sections.find((s) => s.key === key);
  if (!section) throw new Error("Section unavailable");
  return section;
}
export function newEditorKey(prefix: string, existing: readonly string[]): string {
  let i = 1;
  while (existing.includes(prefix + i)) i++;
  return prefix + i;
}
export function applyEditorCommand(definition: TemplateDefinition, command: EditorCommand): TemplateDefinition {
  const next = structuredClone(definition);
  if (command.kind === "complete-import-review") {
    if (!importReviewReady(next)) throw Error("Review every worksheet and provide complete style samples first");
    return checkedDefinition({ ...next, importReview: "reviewed" });
  }
  if (next.origin === "imported") next.importReview = "pending";
  if (command.kind === "add-sheet") {
    next.worksheets.push({ key: command.key, name: command.name, sections: [] });
  } else if (command.kind === "replace-bindings") {
    // Full-schema validation checks every existing reference before accepting.
    return checkedDefinition({ ...next, bindings: command.bindings });
  } else {
    const sheet = findSheet(next, command.sheetKey);
    switch (command.kind) {
      case "rename-sheet":
        sheet.name = command.name;
        break;
      case "remove-sheet":
        next.worksheets = next.worksheets.filter((s) => s.key !== sheet.key);
        break;
      case "move-sheet": {
        const index = next.worksheets.indexOf(sheet),
          target = index + command.delta;
        if (target >= 0 && target < next.worksheets.length) {
          next.worksheets.splice(index, 1);
          next.worksheets.splice(target, 0, sheet);
        }
        break;
      }
      case "put-section": {
        // Validate unknown editor input by replacing only the selected section.
        const raw = command.section;
        if (!raw || typeof raw !== "object" || !("key" in raw) || typeof raw.key !== "string")
          throw new Error("Section key required");
        const index = sheet.sections.findIndex((s) => s.key === raw.key);
        const sections: unknown[] = sheet.sections.slice();
        if (index < 0) sections.push(raw);
        else sections[index] = raw;
        return checkedDefinition({
          ...next,
          worksheets: next.worksheets.map((s) => (s.key === sheet.key ? { ...s, sections } : s)),
        });
      }
      case "remove-section":
        requireSection(sheet, command.sectionKey);
        // Do not silently rewrite formulas, style samples or dependencies.
        sheet.sections = sheet.sections.filter((s) => s.key !== command.sectionKey);
        break;
      case "set-formatting":
        sheet.formatting = worksheetFormattingSchema.parse(command.formatting);
        break;
    }
  }
  return checkedDefinition(next);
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
/** Minimum structural footprint only, never a financial or generated workbook preview. */
export function editorFootprints(sheet: TemplateWorksheet): EditorFootprint[] {
  const placed = new Map<string, EditorFootprint>();
  const byKey = new Map(sheet.sections.map((s) => [s.key, s]));
  const visiting = new Set<string>();
  const place = (s: TemplateSection): EditorFootprint => {
    const prior = placed.get(s.key);
    if (prior) return prior;
    if (visiting.has(s.key)) throw new Error("Cyclic layout");
    visiting.add(s.key);
    let top = s.anchor.row,
      left = s.anchor.column;
    let dynamic = s.kind === "table" || s.kind === "financial";
    if (s.placement) {
      const parent = byKey.get(s.placement.relativeTo);
      if (!parent) throw new Error("Missing layout dependency");
      const p = place(parent);
      dynamic = dynamic || p.dynamic;
      if (s.placement.direction === "below") top = p.bounds.bottom + s.placement.gap + 1;
      else left = p.bounds.right + s.placement.gap + 1;
    }
    const width =
      s.kind === "table"
        ? s.columns.length
        : s.kind === "financial"
          ? s.financial.columns.length
          : s.kind === "label"
            ? s.span
            : 1;
    const height =
      s.kind === "table"
        ? 2 + (s.totals.length ? 1 : 0)
        : s.kind === "financial"
          ? 1 + s.financial.groups.length + (s.financial.grandTotal ? 1 : 0)
          : 1;
    const bounds = { top, left, bottom: top + height - 1, right: left + width - 1 };
    const result = {
      key: s.key,
      kind: s.kind,
      bounds,
      dynamic,
      conflict: false,
      outside: bounds.bottom > L.rows || bounds.right > L.columns,
    };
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
    throw new Error("Imported draft requires its original layout artifact");
  return saveTemplateDraftSchema.parse({
    templateId,
    expectedLatestVersionId,
    sourceArtifactId,
    definition: checkedDefinition(definition),
  });
}
