import { browserText } from "@/lib/offline/browserTransactionMessages";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import { panelsCatalog } from "@/i18n/catalog/panels";
interface Props {
  companyId: number;
  reads: SavedStockQueryRead[];
  index: number;
  setIndex: (index: number) => void;
  search: string;
  setSearch: (query: string) => void;
  now: number;
}
export function OfflineSavedRecords({ companyId, reads, index, setIndex, search, setSearch, now }: Props) {
  const { t: mt } = useModuleTranslation(panelsCatalog);
  const { tNode, t } = useModuleTranslation(offlineWorkspaceCatalog);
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
        aria-label={mt("panels.savedRecords")}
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
      {read && <p>{tNode("offline.records.savedAt", { cachedAt: formatDateTime(read.cachedAt) })}</p>}
      {rows.length > 0 && (
        <>
          <SavedRecordsSearch search={search} setSearch={setSearch} />
          <p>{tNode("offline.records.matches", { count: filtered.length })}</p>
          <div className="overflow-auto">
            <ErpListTable
              companyId={companyId}
              pageKey="offline-saved-records"
              scrollLabel={t("offline-workspace.savedRecords")}
            >
              <TableHeader>
                <TableRow>
                  {columns.map((key) => (
                    <TableHead className="border p-2" key={key}>
                      {key}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.slice(0, 200).map((row, i) => (
                  <TableRow key={i}>
                    {columns.map((key) => (
                      <TableCell className="border p-2" key={key}>
                        {typeof row[key] === "object" ? JSON.stringify(row[key]) : String(row[key] ?? "")}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          </div>
        </>
      )}
      {raw && <pre className="overflow-auto whitespace-pre-wrap text-xs">{raw}</pre>}
    </>
  );
}

function SavedRecordsSearch({ search, setSearch }: { search: string; setSearch: (query: string) => void }) {
  return (
    <Input
      value={search}
      onChange={(e) => setSearch(e.target.value)}
      aria-label={browserText("searchRecords")}
      placeholder={browserText("searchRecords")}
    />
  );
}
