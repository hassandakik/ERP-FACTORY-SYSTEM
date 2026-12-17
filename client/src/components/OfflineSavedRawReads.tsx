// Extracted from ./OfflineSavedWorkspace.tsx
import { useState } from "react";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime } from "@/lib/format";

type SavedRecord = Record<string, unknown>;

function readRecords(read: SavedStockQueryRead | undefined, now: number) {
  let rows: SavedRecord[] = [];
  let raw = "";
  if (read && read.expiresAt > Math.max(now, Date.now())) {
    try {
      const value: unknown = JSON.parse(read.body);
      const data = value && typeof value === "object" && !Array.isArray(value) ? (value as SavedRecord).data : null;
      const list: unknown = Array.isArray(value) ? value : Array.isArray(data) ? data : null;
      if (Array.isArray(list))
        rows = list.filter((x: unknown): x is SavedRecord => !!x && typeof x === "object" && !Array.isArray(x));
      else raw = JSON.stringify(value, null, 2);
    } catch {
      raw = "Unavailable";
    }
  }
  return { rows, raw };
}

const cellText = (value: unknown) => (typeof value === "object" ? JSON.stringify(value) : String(value ?? ""));

/** Generic viewer for a saved read that has no dedicated page: pick a read, search and browse its records. */
export function OfflineSavedRawReads({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const [index, setIndex] = useState(0);
  const [search, setSearch] = useState("");
  const read = reads[index];
  const { rows, raw } = readRecords(read, now);
  const columns: ReadonlyArray<DataTableColumnInput<SavedRecord>> = [
    ...new Set(rows.slice(0, 100).flatMap((row) => Object.keys(row))),
  ]
    .slice(0, 30)
    .map((key) => ({ id: key, header: key, cell: (row: SavedRecord) => cellText(row[key]) }));
  const filtered = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <select
        className="w-full border rounded p-2 bg-background"
        value={index}
        onChange={(e) => {
          setIndex(Number(e.target.value));
          setSearch("");
        }}
      >
        {reads.map((item, i) => (
          <option key={i} value={i}>
            {item.label}
          </option>
        ))}
      </select>
      {read && <p>Saved at {formatDateTime(read.cachedAt)}</p>}
      {rows.length > 0 && (
        <>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search saved records" />
          <p>{filtered.length} matching records · showing up to 200</p>
          <DataTable
            columns={columns}
            rows={filtered.slice(0, 200)}
            rowKey={(_row, i) => i}
            mobileLayout="scroll"
            scrollLabel="Saved records"
            className="text-sm"
          />
        </>
      )}
      {raw && <pre className="overflow-auto whitespace-pre-wrap text-xs">{raw}</pre>}
    </>
  );
}
