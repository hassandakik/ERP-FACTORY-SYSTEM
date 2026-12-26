import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Row = {
  voucherNumber: string;
  voucherDate: string;
  inventoryApplied: boolean | null;
  sourceLocationName: string;
  destinationLocationName: string;
  itemCount: number;
  stockItemNames: string[];
  createdAt: string;
};
function parse(read: SavedStockQueryRead, now: number) {
  if (read.page !== "/sales-tools?tab=transfers" || !isCurrentDefaultRead(read, now)) return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (
    url.pathname !== API.stockTransfers.list.path ||
    [...url.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key))
  )
    return null;
  try {
    const rows: unknown = JSON.parse(read.body);
    return Array.isArray(rows)
      ? {
          rows: rows as Row[],
          start: url.searchParams.get("startDate") || "all dates",
          end: url.searchParams.get("endDate") || "all dates",
          cachedAt: read.cachedAt,
        }
      : null;
  } catch {
    return null;
  }
}

export function OfflineStockTransferHistory({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const saved = reads
    .map((read) => parse(read, now))
    .filter((value): value is NonNullable<ReturnType<typeof parse>> => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4" aria-labelledby="offline-transfer-history-heading">
      <h2 id="offline-transfer-history-heading" className="text-xl font-semibold">
        {t("saved.transfers.stockTransferHistory")}
      </h2>
      {!saved ? (
        <p role="status">{t("saved.transfers.unavailable")}</p>
      ) : (
        <>
          <p>
            {tNode("saved.transfers.rangeScope", {
              start: saved.start,
              end: saved.end,
              cachedAt: formatDateTime(saved.cachedAt),
            })}
          </p>
          <ErpListTable
            pageKey="offline-stock-transfer-history"
            scrollLabel={mt("offline-workspace.stockTransferHistory")}
            mobileLayout="cards"
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("saved.transfers.voucher")}</TableHead>
                <TableHead>{t("saved.transfers.date")}</TableHead>
                <TableHead>{t("saved.transfers.from")}</TableHead>
                <TableHead>{t("saved.transfers.to")}</TableHead>
                <TableHead>{t("saved.transfers.items")}</TableHead>
                <TableHead>{t("saved.transfers.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.rows.map((row, index) => (
                <TableRow key={`${row.voucherNumber}-${index}`}>
                  <TableCell>{row.voucherNumber}</TableCell>
                  <TableCell>{row.voucherDate}</TableCell>
                  <TableCell>{row.sourceLocationName}</TableCell>
                  <TableCell>{row.destinationLocationName}</TableCell>
                  <TableCell>{row.stockItemNames?.join(", ") || row.itemCount}</TableCell>
                  <TableCell>
                    {row.inventoryApplied ? mt("offline-workspace.applied") : mt("offline-workspace.pending")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
