import { describe, expect, it } from "vitest";
import { blankTemplateDefinition, templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import {
  applyEditorCommand,
  buildEditorSave,
  editorFootprints,
  initEditor,
  newEditorKey,
  recordEditorCommand,
  redoEditor,
  undoEditor,
  EDITOR_HISTORY_LIMIT,
} from "../client/src/components/report-builder/editorModel";
const initial = () =>
  applyEditorCommand(blankTemplateDefinition(), { kind: "add-sheet", key: "sheet1", name: "Analysis" });
const label = (key: string, row = 1, column = 1) => ({
  kind: "label",
  key,
  anchor: { row, column },
  text: "Title",
  span: 2,
});
const put = (definition: ReturnType<typeof initial>, section: unknown) =>
  applyEditorCommand(definition, { kind: "put-section", sheetKey: "sheet1", section });
describe("report layout editor", () => {
  it("creates, renames, reorders and removes sheets without mutating original", () => {
    const base = initial();
    const added = applyEditorCommand(base, { kind: "add-sheet", key: "sheet2", name: "Detail" });
    const moved = applyEditorCommand(added, { kind: "move-sheet", sheetKey: "sheet2", delta: -1 });
    const renamed = applyEditorCommand(moved, { kind: "rename-sheet", sheetKey: "sheet2", name: "Detail revised" });
    expect(renamed.worksheets.map((s) => s.name)).toEqual(["Detail revised", "Analysis"]);
    expect(applyEditorCommand(renamed, { kind: "remove-sheet", sheetKey: "sheet2" }).worksheets).toEqual(
      base.worksheets
    );
    expect(base.worksheets).toHaveLength(1);
  });
  it("rejects duplicate worksheet names and invalid section configurations", () => {
    expect(() => applyEditorCommand(initial(), { kind: "add-sheet", key: "sheet2", name: "analysis" })).toThrow();
    expect(() => put(initial(), { ...label("x"), sql: "SELECT secret" })).toThrow();
    expect(() => put(initial(), { ...label("x"), anchor: { row: 0, column: 1 } })).toThrow();
  });
  it("preserves stable keys on anchor updates and refuses dangling dependencies", () => {
    const base = put(put(initial(), label("heading")), {
      ...label("other", 5),
      placement: { relativeTo: "heading", direction: "below", gap: 2 },
    });
    expect(() =>
      applyEditorCommand(base, { kind: "remove-section", sheetKey: "sheet1", sectionKey: "heading" })
    ).toThrow();
    const edited = put(base, label("heading", 3, 1));
    expect(editorFootprints(edited.worksheets[0]).map((f) => f.bounds.top)).toEqual([3, 6]);
    expect(base.worksheets[0].sections[0].anchor.row).toBe(1);
  });
  it("shows minimum geometric overlap without promising generated layout", () => {
    const base = put(put(initial(), label("a")), label("b", 1, 2));
    expect(editorFootprints(base.worksheets[0]).every((f) => f.conflict)).toBe(true);
    const outside = put(initial(), label("outside", 1, 512));
    expect(editorFootprints(outside.worksheets[0])[0].outside).toBe(true);
  });
  it("supports bounded undo/redo, clears redo on edit and ignores no-op", () => {
    let h = initEditor(initial());
    for (let i = 0; i < 30; i++)
      h = recordEditorCommand(h, { kind: "rename-sheet", sheetKey: "sheet1", name: "Sheet " + i });
    expect(h.past).toHaveLength(EDITOR_HISTORY_LIMIT);
    const previous = undoEditor(h);
    expect(redoEditor(previous).present).toEqual(h.present);
    expect(
      recordEditorCommand(previous, { kind: "rename-sheet", sheetKey: "sheet1", name: "New name" }).future
    ).toEqual([]);
    expect(recordEditorCommand(h, { kind: "rename-sheet", sheetKey: "sheet1", name: "Sheet 29" })).toBe(h);
  });
  it("retains imported origin, pending review and original samples while editing", () => {
    const base = templateDefinitionSchema.parse({
      ...put(initial(), label("a")),
      origin: "imported",
      importReview: "pending",
      worksheets: [
        {
          ...put(initial(), label("a")).worksheets[0],
          formatting: {
            imported: {
              sourceSheet: "Analysis",
              reviewedOmissions: true,
              samples: [{ sectionKey: "a", sourceColumn: 1, labelRow: 2 }],
            },
          },
        },
      ],
    });
    const edited = put(base, label("a", 3));
    expect(edited.origin).toBe("imported");
    expect(edited.importReview).toBe("pending");
    expect(edited.worksheets[0].formatting).toEqual(base.worksheets[0].formatting);
  });
  it("validates a save against expected version and private artifact", () => {
    const templateId = "00000000-0000-4000-8000-000000000001",
      version = "00000000-0000-4000-8000-000000000002";
    expect(buildEditorSave(templateId, version, null, initial())).toMatchObject({
      templateId,
      expectedLatestVersionId: version,
      sourceArtifactId: null,
    });
    expect(() => buildEditorSave(templateId, "invalid", null, initial())).toThrow();
    expect(() => buildEditorSave(templateId, version, version, initial())).toThrow();
  });
  it("validates formatting references and stable generated keys", () => {
    expect(newEditorKey("section", ["section1", "section3"])).toBe("section2");
    expect(() =>
      applyEditorCommand(put(initial(), label("a")), {
        kind: "set-formatting",
        sheetKey: "sheet1",
        formatting: { overrides: [{ sectionKey: "unknown", role: "all", style: { bold: true } }] },
      })
    ).toThrow();
    const next = applyEditorCommand(put(initial(), label("a")), {
      kind: "set-formatting",
      sheetKey: "sheet1",
      formatting: { overrides: [{ sectionKey: "a", role: "all", style: { fill: "#aabbcc" } }] },
    });
    expect(next.worksheets[0].formatting?.overrides[0].style.fill).toBe("#AABBCC");
  });
  it("rejects removing bindings referenced by a table", () => {
    const base = applyEditorCommand(initial(), {
      kind: "replace-bindings",
      bindings: [{ key: "source", source: "erp-containers", companyIds: [1], period: { mode: "current" } }],
    });
    const bound = put(base, {
      key: "table",
      kind: "table",
      anchor: { row: 1, column: 1 },
      bindingKey: "source",
      columns: [{ field: "recordId", header: "ID" }],
    });
    expect(() => applyEditorCommand(bound, { kind: "replace-bindings", bindings: [] })).toThrow();
    expect(editorFootprints(bound.worksheets[0])[0].dynamic).toBe(true);
  });
});
