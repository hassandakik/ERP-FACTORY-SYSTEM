import { Input } from "@/components/ui/input";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
interface Props {
  reads: SavedStockQueryRead[];
  index: number;
  setIndex: (index: number) => void;
  search: string;
  setSearch: (query: string) => void;
  now: number;
}
export function OfflineSavedRecords({ reads, index, setIndex, search, setSearch, now }: Props) {
  const read = reads[index];
  let rows: Record<string, unknown>[] = [];
  let raw = "";
  if (read && read.expiresAt > Math.max(now, Date.now())) {
    try {
      const value = JSON.parse(read.body);
      const list = Array.isArray(value) ? value : Array.isArray(value?.data) ? value.data : null;
      if (list) rows = list.filter((x: unknown) => x && typeof x === "object" && !Array.isArray(x));
      else raw = JSON.stringify(value, null, 2);
    } catch {
      raw = "Unavailable";
    }
  }
  const columns = [...new Set(rows.slice(0, 100).flatMap((row) => Object.keys(row)))].slice(0, 30);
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
      {read && <p>Saved at {new Date(read.cachedAt).toLocaleString()}</p>}
      {rows.length > 0 && (
        <>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search saved records" />
          <p>{filtered.length} matching records · showing up to 200</p>
          <div className="overflow-auto">
            <table className="text-sm border-collapse" data-mobile-matrix>
              <thead>
                <tr>
                  {columns.map((key) => (
                    <th className="border p-2" key={key}>
                      {key}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 200).map((row, i) => (
                  <tr key={i}>
                    {columns.map((key) => (
                      <td className="border p-2" key={key}>
                        {typeof row[key] === "object" ? JSON.stringify(row[key]) : String(row[key] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {raw && <pre className="overflow-auto whitespace-pre-wrap text-xs">{raw}</pre>}
    </>
  );
}
