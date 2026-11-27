import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import type { EditorFootprint } from "./editorModel";
import { columnLabel } from "./editorGridLabels";

interface Props {
  footprints: readonly EditorFootprint[];
  selectedKey: string | null;
  onSelect: (row: number, column: number, sectionKey: string | null) => void;
}
export function FootprintChips({ footprints, selectedKey, onSelect }: Props) {
  return (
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
  );
}
