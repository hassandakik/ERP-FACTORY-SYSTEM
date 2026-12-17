import { useMemo, useState } from "react";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { Input } from "@/components/ui/input";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { formatDateTime, formatNumber } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

type Row = {
  itemName: string;
  quantity: string;
  rate: string;
  lineTotal: string;
  containerNumber: string;
  offloadDate: string | null;
};
type Saved = { query: string; rows: Row[]; cachedAt: number };
const numeric = (value: unknown) => typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));

function parseSaved(read: SavedStockQueryRead, now: number): Saved | null {
  if (
    (read.page !== "/stock" && read.page !== "/offload-item-search") ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    if (
      url.origin !== "https://offline.invalid" ||
      url.pathname !== offlineApi.offloadItemSearch ||
      url.hash ||
      [...url.searchParams.keys()].some((key) => key !== "q") ||
      url.searchParams.getAll("q").length !== 1
    )
      return null;
    const query = url.searchParams.get("q")?.trim() ?? "";
    const rows = JSON.parse(read.body) as unknown;
    if (
      !query ||
      query.length > 200 ||
      !Array.isArray(rows) ||
      rows.length > 20_000 ||
      !rows.every((row) => {
        if (!row || typeof row !== "object" || Array.isArray(row)) return false;
        const value = row as Record<string, unknown>;
        return (
          typeof value.itemName === "string" &&
          typeof value.containerNumber === "string" &&
          (value.offloadDate === null || typeof value.offloadDate === "string") &&
          numeric(value.quantity) &&
          numeric(value.rate) &&
          numeric(value.lineTotal)
        );
      })
    )
      return null;
    return { query, rows: rows as Row[], cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}

const amount = (value: number) => formatNumber(value, { maximumFractionDigits: 2 });

export function OfflineOffloadItemSearch({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const saved = useMemo(
    () =>
      reads
        .map((read) => parseSaved(read, now))
        .filter((value): value is Saved => value !== null)
        .sort((a, b) => b.cachedAt - a.cachedAt),
    [reads, now]
  );
  const [selected, setSelected] = useState(0);
  const [filter, setFilter] = useState("");
  const current = saved[selected] ?? saved[0];
  const rows = current?.rows.filter((row) => JSON.stringify(row).toLowerCase().includes(filter.toLowerCase())) ?? [];
  const quantity = current?.rows.reduce((sum, row) => sum + Number(row.quantity), 0) ?? 0;
  const value = current?.rows.reduce((sum, row) => sum + Number(row.lineTotal), 0) ?? 0;
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-offload-search-heading">
      <h2 id="offline-offload-search-heading" className="text-xl font-semibold">
        Offload Item Search
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved results for one exact search at a time. New searches, suppliers, purchase orders, exports, container
        details, and edits require a connection.
      </p>
      {!current ? (
        <p role="status">No Offload Item Search was saved for offline use.</p>
      ) : (
        <>
          <label className="space-y-1 block">
            <span>Saved search</span>
            <select
              className="w-full border rounded p-2 bg-background"
              value={selected}
              onChange={(event) => {
                setSelected(Number(event.target.value));
                setFilter("");
              }}
            >
              {saved.map((item, index) => (
                <option key={`${item.query}:${item.cachedAt}`} value={index}>
                  {item.query} · {formatDateTime(item.cachedAt)}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-muted-foreground">
            Saved at {formatDateTime(current.cachedAt)}. This is one complete response; searches and snapshots are never
            combined.
          </p>
          <p>
            {current.rows.length} lines · {new Set(current.rows.map((row) => row.containerNumber)).size} containers ·
            quantity {amount(quantity)} · value {amount(value)}
          </p>
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter this saved result"
          />
          <ErpListTable
            companyId={companyId}
            pageKey="offline-offload-search"
            scrollLabel="Saved offload search results"
          >
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Container</TableHead>
                <TableHead>Offload date</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead>Price / BL</TableHead>
                <TableHead>Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow key={`${row.containerNumber}:${row.itemName}:${index}`}>
                  <TableCell>{row.itemName}</TableCell>
                  <TableCell>{row.containerNumber}</TableCell>
                  <TableCell>{row.offloadDate ?? "—"}</TableCell>
                  <TableCell>{amount(Number(row.quantity))}</TableCell>
                  <TableCell>{amount(Number(row.rate))}</TableCell>
                  <TableCell>{amount(Number(row.lineTotal))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
