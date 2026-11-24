import type { TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { editorFootprints } from "./editorModel";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import { columnLabel } from "./editorGridLabels";
import { EditorGridCell } from "./EditorGridCell";
import { FootprintChips } from "./FootprintChips";
export { columnLabel };
const ROWS = 16,
  COLS = 10;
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
                {columns.map((c) => (
                  <EditorGridCell
                    key={c}
                    sheet={sheet}
                    footprints={footprints}
                    r={r}
                    c={c}
                    selectedKey={selectedKey}
                    selected={row === r && column === c}
                    onSelect={onSelect}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <FootprintChips footprints={footprints} selectedKey={selectedKey} onSelect={onSelect} />
    </div>
  );
}
