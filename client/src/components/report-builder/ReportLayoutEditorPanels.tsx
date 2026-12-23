import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import type { TemplateDefinition, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import type { EditorHistoryState, EditorSelection } from "./useEditorSession";

function saveStatus(readOnly: boolean | undefined, dirty: boolean): string {
  if (readOnly) return "Read only";
  return dirty ? "Unsaved changes" : "Saved draft";
}
interface ToolbarProps {
  doc: EditorHistoryState;
  readOnly?: boolean;
  canSave: boolean;
  save: () => Promise<void>;
}
export function EditorToolbar({ doc, readOnly, canSave, save }: ToolbarProps) {
  const { disabled, dirty, history } = doc;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="me-auto text-lg font-semibold">Report layout editor</h2>
      <span role="status" className="text-sm text-muted-foreground">
        {saveStatus(readOnly, dirty)}
      </span>
      <Button type="button" variant="outline" disabled={disabled || !history.past.length} onClick={doc.undo}>
        Undo
      </Button>
      <Button type="button" variant="outline" disabled={disabled || !history.future.length} onClick={doc.redo}>
        Redo
      </Button>
      <Button type="button" disabled={disabled || !canSave || !dirty} onClick={() => void save()}>
        {doc.saving ? "Saving…" : "Save draft"}
      </Button>
    </div>
  );
}

interface MessageProps {
  doc: EditorHistoryState;
  readOnly?: boolean;
  canSave: boolean;
}
export function EditorMessages({ doc, readOnly, canSave }: MessageProps) {
  const { definition, error, notice } = doc;
  return (
    <>
      {!canSave && !readOnly && <p className="text-sm text-muted-foreground">Draft persistence is not connected.</p>}
      {definition.origin === "imported" && (
        <p className="rounded border p-2 text-sm">
          Imported layout · {definition.importReview === "reviewed" ? "reviewed" : "review pending"}. The original
          sanitized style artifact remains attached; actual formatting requires generation preview.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </>
  );
}

interface TabProps {
  worksheets: readonly TemplateWorksheet[];
  activeKey: string | undefined;
  disabled: boolean;
  onSelect: (key: string) => void;
  onAdd: () => void;
}
export function WorksheetTabs({ worksheets, activeKey, disabled, onSelect, onAdd }: TabProps) {
  return (
    <div className="flex flex-wrap gap-2" aria-label="Worksheets">
      {worksheets.map((s) => (
        <Button
          type="button"
          key={s.key}
          variant={activeKey === s.key ? "default" : "outline"}
          aria-pressed={activeKey === s.key}
          onClick={() => onSelect(s.key)}
        >
          {s.name}
        </Button>
      ))}
      <Button type="button" variant="outline" disabled={disabled} onClick={onAdd}>
        Add worksheet
      </Button>
    </div>
  );
}

function withinLimit(n: number, max: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= max;
}
/** A row or column number. It can be emptied while typing; leaving it unfinished shows the current cell again. */
function CoordinateInput({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  const [unfinished, setUnfinished] = useState<string | null>(null);
  return (
    <NumericInput
      min={1}
      max={max}
      value={unfinished ?? value}
      onBlur={() => setUnfinished(null)}
      onChange={(e) => {
        const n = Number(e.target.value);
        const valid = withinLimit(n, max);
        setUnfinished(valid ? null : e.target.value);
        if (valid) onChange(n);
      }}
    />
  );
}
export type NewSectionKind = "label" | "pending" | "table";
interface CellToolbarProps {
  definition: TemplateDefinition;
  selection: EditorSelection;
  disabled: boolean;
  addSection: (kind: NewSectionKind) => void;
}
export function CellToolbar({ definition, selection, disabled, addSection }: CellToolbarProps) {
  const { row, setRow, column, setColumn, bindingKey, setBindingKey } = selection;
  const hasBinding = definition.bindings.some((b) => b.key === bindingKey);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="w-28 text-sm">
        Go to row
        <CoordinateInput max={L.rows} value={row} onChange={setRow} />
      </label>
      <label className="w-28 text-sm">
        Go to column
        <CoordinateInput max={L.columns} value={column} onChange={setColumn} />
      </label>
      <Button type="button" variant="outline" disabled={disabled} onClick={() => addSection("label")}>
        Add label
      </Button>
      <Button type="button" variant="outline" disabled={disabled} onClick={() => addSection("pending")}>
        Add placeholder
      </Button>
      <label className="text-sm">
        Table source
        <select
          className="block rounded border bg-background p-2"
          disabled={disabled}
          value={hasBinding ? bindingKey : ""}
          onChange={(e) => setBindingKey(e.target.value)}
        >
          <option value="">Select binding</option>
          {definition.bindings.map((b) => (
            <option key={b.key} value={b.key}>
              {b.key} · {b.source}
            </option>
          ))}
        </select>
      </label>
      <Button type="button" variant="outline" disabled={disabled || !hasBinding} onClick={() => addSection("table")}>
        Add table
      </Button>
    </div>
  );
}
