import { useMemo, useState } from "react";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { Input } from "@/components/ui/input";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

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
  const matchesReadPageStockOffload = () =>
    (read.page !== "/stock" && read.page !== "/offload-item-search") ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length;
  if (matchesReadPageStockOffload()) return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    if (
      url.origin !== "https://offline.invalid" ||
      url.pathname !== API.offloads.itemSearch.path ||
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

const amount = (value: number) => formatNumber(value);

export function OfflineOffloadItemSearch({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t } = useModuleTranslation(savedReportCatalog);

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
        {t("saved.offload.offloadItemSearch")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("saved.offload.searchScope")}</p>
      {!current ? (
        <p role="status">{t("saved.offload.unavailable")}</p>
      ) : (
        <>
          <label className="space-y-1 block">
            <span>{t("saved.offload.savedSearch")}</span>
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
          <OffloadCaptureTotals rows={current.rows} cachedAt={current.cachedAt} quantity={quantity} value={value} />
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder={t("saved.offload.filter")}
          />
          <SavedOffloadItemsTable companyId={companyId} rows={rows} />
        </>
      )}
    </section>
  );
}

function SavedOffloadItemsTable({ companyId, rows }: { companyId: number; rows: Row[] }) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t } = useModuleTranslation(savedReportCatalog);
  return (
    <ErpListTable
      companyId={companyId}
      pageKey="offline-offload-search"
      scrollLabel={mt("offline-workspace.savedOffloadSearchResults")}
    >
      <TableHeader>
        <TableRow>
          <TableHead>{t("saved.offload.item")}</TableHead>
          <TableHead>{t("saved.offload.container")}</TableHead>
          <TableHead>{t("saved.offload.offloadDate")}</TableHead>
          <TableHead>{t("saved.offload.quantity")}</TableHead>
          <TableHead>{t("saved.offload.priceBl")}</TableHead>
          <TableHead>{t("saved.offload.total")}</TableHead>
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
  );
}

function OffloadCaptureTotals({
  rows,
  cachedAt,
  quantity,
  value,
}: {
  rows: Saved["rows"];
  cachedAt: number;
  quantity: number;
  value: number;
}) {
  const { t } = useModuleTranslation(savedReportCatalog);
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t("saved.offload.savedScope", { cachedAt: formatDateTime(cachedAt) })}
      </p>
      <p>
        {t("saved.offload.totals", {
          count: rows.length,
          containers: new Set(rows.map((row) => row.containerNumber)).size,
          quantity: amount(quantity),
          value: amount(value),
        })}
      </p>
    </>
  );
}
