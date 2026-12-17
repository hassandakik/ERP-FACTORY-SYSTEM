import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import type { SavedRead, Workspace } from "./offlineSavedWorkspaceData";
import { formatDateTime } from "@/lib/format";

type Row = Record<string, unknown>;

/** The records of a saved list response, or its formatted JSON when it is not a list. */
function savedContent(read: SavedRead | undefined, now: number): { rows: Row[]; raw: string } {
  if (!read || read.expiresAt <= Math.max(now, Date.now())) return { rows: [], raw: "" };
  try {
    const value = JSON.parse(read.body);
    const list = Array.isArray(value) ? value : Array.isArray(value?.data) ? value.data : null;
    if (!list) return { rows: [], raw: JSON.stringify(value, null, 2) };
    return { rows: list.filter((x: unknown) => x && typeof x === "object" && !Array.isArray(x)), raw: "" };
  } catch {
    return { rows: [], raw: "Unavailable" };
  }
}

const cellText = (value: unknown) => (typeof value === "object" ? JSON.stringify(value) : String(value ?? ""));

/** Generic read-only view of any saved response, for URLs that open no saved ERP page. */
export function OfflineSavedRecordsViewer({
  workspace,
  index,
  search,
  now,
  onIndexChange,
  onSearchChange,
}: {
  workspace: Workspace;
  index: number;
  search: string;
  now: number;
  onIndexChange: (index: number) => void;
  onSearchChange: (search: string) => void;
}) {
  const read = workspace.reads[index];
  const { rows, raw } = savedContent(read, now);
  const columns = [...new Set(rows.slice(0, 100).flatMap((row) => Object.keys(row)))].slice(0, 30);
  const filtered = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <select
        className="w-full border rounded p-2 bg-background"
        value={index}
        onChange={(e) => onIndexChange(Number(e.target.value))}
      >
        {workspace.reads.map((item, i) => (
          <option key={i} value={i}>
            {item.label}
          </option>
        ))}
      </select>
      {read && <p>Saved at {formatDateTime(read.cachedAt)}</p>}
      {rows.length > 0 && (
        <>
          <Input value={search} onChange={(e) => onSearchChange(e.target.value)} placeholder="Search saved records" />
          <p>{filtered.length} matching records · showing up to 200</p>
          <DataTable
            columns={columns.map((key) => ({ id: key, header: key, cell: (row: Row) => cellText(row[key]) }))}
            rows={filtered.slice(0, 200)}
            rowKey={(_row, i) => i}
            mobileLayout="scroll"
            className="text-sm"
          />
        </>
      )}
      {raw && <pre className="overflow-auto whitespace-pre-wrap text-xs">{raw}</pre>}
    </>
  );
}
