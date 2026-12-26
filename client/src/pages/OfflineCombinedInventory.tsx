import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Row = {
  stockItemId?: number | null;
  stockItemCode: string;
  stockItemName: string;
  stockGroupName: string;
  inHandQty: number;
  otwQty: number;
  totalQty: number;
};
type Capture = { cachedAt: number; locationIds: number[]; rows: Row[] };
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const TEXT_FIELDS = ["stockItemName", "stockItemCode", "stockGroupName"] as const;

function isRow(value: unknown): value is Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    (row.stockItemId == null || Number.isSafeInteger(row.stockItemId)) &&
    TEXT_FIELDS.every((field) => typeof row[field] === "string") &&
    number(row.inHandQty) &&
    number(row.otwQty) &&
    number(row.totalQty) &&
    Math.abs(row.inHandQty + row.otwQty - row.totalQty) < 1e-9
  );
}

function parse(read: SavedStockQueryRead, companyId: number, now: number): Capture | null {
  try {
    if (!isCurrentDefaultRead(read, now) || read.page !== "/inventory") return null;
    const url = new URL(read.label, "https://offline.invalid");
    if (url.pathname !== API.offlineReports.combinedInventory.path || url.search || url.hash) return null;
    const value = JSON.parse(read.body) as Record<string, unknown>;
    if (
      value.basisVersion !== "combined-inventory-atomic-v1" ||
      value.companyId !== companyId ||
      value.complete !== true ||
      !Array.isArray(value.locationIds) ||
      !Array.isArray(value.rows) ||
      value.rows.length > 5_000
    )
      return null;
    const locations = value.locationIds as unknown[];
    const rows: unknown[] = value.rows;
    if (!locations.every((id) => Number.isSafeInteger(id) && Number(id) > 0) || !rows.every(isRow)) return null;
    return { cachedAt: read.cachedAt, locationIds: locations as number[], rows };
  } catch {
    return null;
  }
}

const qty = (value: number) => formatNumber(value, { maximumFractionDigits: 3 });
export function OfflineCombinedInventory({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const capture = reads
    .map((read) => parse(read, companyId, now))
    .filter((value): value is Capture => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-combined-inventory-heading">
      <h2 id="offline-combined-inventory-heading" className="text-xl font-semibold">
        {t("saved.combined.combinedInventory")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("saved.combined.inventoryScope")}</p>
      {!capture ? (
        <p role="status">{t("saved.combined.missingSnapshot")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("saved.combined.locationsSaved", {
              locationIds: capture.locationIds.join(", "),
              cachedAt: formatDateTime(capture.cachedAt),
            })}
          </p>
          <ErpListTable
            companyId={companyId}
            pageKey={`offline-combined-inventory-${capture.cachedAt}`}
            scrollLabel={mt("offline-workspace.savedCombinedInventory")}
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("saved.combined.code")}</TableHead>
                <TableHead>{t("saved.combined.item")}</TableHead>
                <TableHead>{t("saved.combined.group")}</TableHead>
                <TableHead>{t("saved.combined.inHand")}</TableHead>
                <TableHead>OTW</TableHead>
                <TableHead>{t("saved.combined.total")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {capture.rows.map((row) => (
                <TableRow key={row.stockItemId ?? `${row.stockItemCode}:${row.stockItemName}`}>
                  <TableCell>{row.stockItemCode}</TableCell>
                  <TableCell>{row.stockItemName}</TableCell>
                  <TableCell>{row.stockGroupName || mt("offline-workspace.unassigned")}</TableCell>
                  <TableCell>{qty(row.inHandQty)}</TableCell>
                  <TableCell>{qty(row.otwQty)}</TableCell>
                  <TableCell>{qty(row.totalQty)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
