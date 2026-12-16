import { createContext, useContext, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { MhdRow } from "./MhdCoverage";
import { draftTotals, newDraft, setQuantity } from "./mhdDraftStorage";
import { useMhdDraft } from "./useMhdDraft";

const Editor = createContext<ReturnType<typeof useMhdDraft> | null>(null);
export function useDraftColumn() {
  return useContext(Editor) !== null;
}
export function DraftHeader() {
  return useDraftColumn() ? (
    <th className="sticky end-0 z-10 bg-muted px-3 text-end whitespace-nowrap">Proforma Qty</th>
  ) : null;
}
export function DraftCell({ row }: { row?: MhdRow }) {
  const editor = useContext(Editor);
  if (!editor) return null;
  if (!row) return <td />;
  const selected = !!editor.draft.lines[row.stockItemId];
  return (
    <td
      data-mhd-selected={selected}
      className={
        "sticky end-0 px-3 py-1 text-end " + (selected ? "bg-emerald-100 dark:bg-emerald-950" : "bg-background")
      }
    >
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={9}
        className="w-24 rounded-md border bg-background px-2 py-1.5 text-end tabular-nums focus:ring-2 focus:ring-primary"
        aria-label={"Proforma quantity for " + row.stockItemName}
        data-mhd-qty={row.stockItemId}
        placeholder="0"
        value={editor.draft.lines[row.stockItemId]?.qty ?? ""}
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key !== "Enter") return;
          e.preventDefault();
          const inputs = Array.from(
            e.currentTarget.closest("table")?.querySelectorAll<HTMLInputElement>("input[data-mhd-qty]") ?? []
          );
          inputs[inputs.indexOf(e.currentTarget) + 1]?.focus();
        }}
        onChange={(e) => {
          const raw = e.target.value;
          if (!/^\d{0,9}$/.test(raw)) return;
          editor.edit(setQuantity(editor.draft, row, Number(raw)));
        }}
      />
    </td>
  );
}
function SelectedLines() {
  const editor = useContext(Editor);
  if (!editor) return null;
  const lines = Object.values(editor.draft.lines);
  return (
    <div className="flex-1 overflow-auto">
      {lines.length ? (
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="text-start p-2">Selected items</th>
              <DraftHeader />
            </tr>
          </thead>
          <tbody>
            {lines.map((row) => (
              <tr key={row.stockItemId} className="border-t">
                <td className="p-2">
                  {row.stockItemCode} · {row.stockItemName}
                </td>
                <DraftCell row={row} />
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="p-4">Enter quantities in inventory to add items.</p>
      )}
    </div>
  );
}
export function MhdDraftEditor({ scope, children }: { scope: string; children: ReactNode }) {
  const editor = useMhdDraft(scope);
  const { draft, list, edit, save, open, status } = editor;
  const [selected, setSelected] = useState(false);
  const totals = draftTotals(draft);
  return (
    <Editor.Provider value={editor}>
      <div className="flex flex-wrap gap-2 items-center px-3 py-1 border-b text-xs">
        <input
          className="h-8 w-40 bg-background border rounded px-2"
          aria-label="Draft name"
          maxLength={100}
          placeholder="Proforma name"
          value={draft.name}
          onChange={(e) => edit({ ...draft, name: e.target.value })}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setSelected(false);
            void open(newDraft());
          }}
        >
          New
        </Button>
        <select
          aria-label="Open draft"
          className="h-8 max-w-48 bg-background border rounded px-2"
          value=""
          onChange={(e) => {
            const next = list[Number(e.target.value)];
            if (next) void open(next);
          }}
        >
          <option value="" disabled>
            Open draft ({list.length})
          </option>
          {list.map((d, i) => (
            <option key={i} value={i}>
              {d.name.trim() || "Proforma"} · {new Date(d.updated).toLocaleString()}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant={selected ? "default" : "outline"}
          aria-pressed={selected}
          onClick={() => setSelected(!selected)}
        >
          {selected ? "Back to inventory" : "Selected only"}
        </Button>
      </div>
      <div hidden={selected} className={selected ? "hidden" : "contents"}>{children}</div>
      {selected && <SelectedLines />}
      <div className="flex flex-wrap items-center gap-3 px-3 py-2 border-t bg-background text-xs tabular-nums">
        <strong>
          {totals.items} items · {totals.bales.toLocaleString()} bales · {totals.kg.toLocaleString()} kg
        </strong>
        {!!totals.unknown && <span>Weight unknown for {totals.unknown} bales</span>}
        <span role="status" className="ms-auto">
          {status}
        </span>
        <Button size="sm" onClick={() => void save()}>
          Save
        </Button>
      </div>
    </Editor.Provider>
  );
}
