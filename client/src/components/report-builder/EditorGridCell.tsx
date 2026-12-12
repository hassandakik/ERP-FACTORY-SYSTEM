import type { TemplateSection, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { EditorFootprint } from "./editorModel";
import { columnLabel } from "./editorGridLabels";

function covers(f: EditorFootprint, r: number, c: number): boolean {
  return r >= f.bounds.top && r <= f.bounds.bottom && c >= f.bounds.left && c <= f.bounds.right;
}
function anchorText(section: TemplateSection): string {
  if (section.kind === "label") return section.text;
  return section.kind === "pending" ? section.label : section.key;
}
function cellTone(overlap: boolean, selected: boolean, occupied: boolean): string {
  if (overlap) return "bg-destructive/20";
  if (selected) return "bg-primary/20";
  return occupied ? "bg-muted" : "bg-background";
}
interface CellProps {
  sheet: TemplateWorksheet;
  footprints: readonly EditorFootprint[];
  r: number;
  c: number;
  selectedKey: string | null;
  selected: boolean;
  onSelect: (row: number, column: number, sectionKey: string | null) => void;
}
export function EditorGridCell({ sheet, footprints, r, c, selectedKey, selected, onSelect }: CellProps) {
  const hits = footprints.filter((f) => covers(f, r, c));
  const f = hits.find((v) => v.key === selectedKey) ?? hits[0];
  const section = sheet.sections.find((s) => s.key === f?.key);
  const anchor = f?.bounds.top === r && f.bounds.left === c;
  const text = anchor && section ? anchorText(section) : "";
  return (
    <td className="border p-0 align-top">
      <button
        type="button"
        aria-label={columnLabel(c) + r + (section ? " " + section.key : " empty")}
        aria-pressed={selected}
        className={
          "block h-9 w-full overflow-hidden whitespace-nowrap px-1 text-start focus-visible:outline focus-visible:outline-2 " +
          cellTone(hits.length > 1, selected, !!f)
        }
        title={text || section?.key}
        onClick={() => onSelect(r, c, section?.key ?? null)}
      >
        {text}
        {anchor && f?.dynamic ? " ↕" : ""}
      </button>
    </td>
  );
}
