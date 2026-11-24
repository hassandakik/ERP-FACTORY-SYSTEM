import type { TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { editorFootprints } from "./editorModel";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
const ROWS = 16,
  COLS = 10;
export function columnLabel(index: number): string {
  let result = "";
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  return result;
}
interface Props {
  sheet: TemplateWorksheet;
  row: number;
  column: number;
  selectedKey: string | null;
  onSelect: (row: number, column: number, sectionKey: string | null) => void;
}
export function EditorGrid({ sheet, row, column, selectedKey, onSelect }: Props) {
  const footprints = editorFootprints(sheet);
  const startRow = Math.min(Math.floor((row - 1) / ROWS) * ROWS + 1, L.rows - ROWS + 1);
  const startCol = Math.min(Math.floor((column - 1) / COLS) * COLS + 1, L.columns - COLS + 1);
  const rows = Array.from({ length: ROWS }, (_, i) => startRow + i);
  const columns = Array.from({ length: COLS }, (_, i) => startCol + i);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Layout sketch only. Dynamic sections can grow; original imported colors and final values are not previewed here.
      </p>
      {footprints.some((f) => f.conflict || f.outside) && (
        <p role="alert" className="text-sm text-destructive">
          Minimum section footprints overlap or exceed supported bounds. Review anchors before generating.
        </p>
      )}
      <div className="overflow-auto rounded-md border">
        <table className="w-full table-fixed border-collapse text-xs" style={{ minWidth: 900 }}>
          <caption className="sr-only">Worksheet layout coordinates</caption>
          <thead>
            <tr>
              <th className="w-12 border bg-muted">Row</th>
              {columns.map((c) => (
                <th key={c} className="border bg-muted p-1">
                  {columnLabel(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r}>
                <th scope="row" className="border bg-muted font-normal">
                  {r}
                </th>
                {columns.map((c) => {
                  const hits = footprints.filter(
                    (f) => r >= f.bounds.top && r <= f.bounds.bottom && c >= f.bounds.left && c <= f.bounds.right
                  );
                  const f = hits.find((v) => v.key === selectedKey) ?? hits[0];
                  const section = sheet.sections.find((s) => s.key === f?.key);
                  const anchor = f?.bounds.top === r && f.bounds.left === c;
                  const text =
                    anchor && section
                      ? section.kind === "label"
                        ? section.text
                        : section.kind === "pending"
                          ? section.label
                          : section.key
                      : "";
                  const selected = row === r && column === c;
                  return (
                    <td key={c} className="border p-0 align-top">
                      <button
                        type="button"
                        aria-label={columnLabel(c) + r + (section ? " " + section.key : " empty")}
                        aria-pressed={selected}
                        className={
                          "block h-9 w-full overflow-hidden whitespace-nowrap px-1 text-left focus-visible:outline focus-visible:outline-2 " +
                          (hits.length > 1
                            ? "bg-destructive/20"
                            : selected
                              ? "bg-primary/20"
                              : f
                                ? "bg-muted"
                                : "bg-background")
                        }
                        title={text || section?.key}
                        onClick={() => onSelect(r, c, section?.key ?? null)}
                      >
                        {text}
                        {anchor && f?.dynamic ? " ↕" : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {footprints.map((f) => (
          <button
            type="button"
            key={f.key}
            className="rounded border px-2 py-1"
            aria-pressed={selectedKey === f.key}
            onClick={() => onSelect(Math.min(f.bounds.top, L.rows), Math.min(f.bounds.left, L.columns), f.key)}
          >
            {f.key} · {columnLabel(f.bounds.left)}
            {f.bounds.top}
            {f.dynamic ? " (dynamic)" : ""}
            {f.conflict || f.outside ? " — review" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
