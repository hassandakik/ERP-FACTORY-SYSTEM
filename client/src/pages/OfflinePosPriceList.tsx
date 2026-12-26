import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { API } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Row = {
  stockItemId: number;
  code: string;
  name: string;
  stockGroupName: string;
  sellingPrice: string | null;
  quantity: string;
};
type Saved = { locationId: number; fromDate: string; toDate: string; rows: Row[]; cachedAt: number };

function isRow(value: unknown): value is Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(row.stockItemId) &&
    typeof row.code === "string" &&
    typeof row.name === "string" &&
    typeof row.stockGroupName === "string" &&
    (row.sellingPrice === null || typeof row.sellingPrice === "string") &&
    typeof row.quantity === "string"
  );
}

function parsePriceListFilters(read: SavedStockQueryRead) {
  const url = new URL(read.label, "https://offline.invalid");
  if (url.origin !== "https://offline.invalid" || url.pathname !== API.pos.priceList.path || url.hash) return null;
  const locationId = Number(url.searchParams.get("locationId"));
  if (!Number.isSafeInteger(locationId) || locationId <= 0 || url.searchParams.getAll("locationId").length !== 1)
    return null;
  const allowed = new Set(["locationId", "fromDate", "toDate"]);
  if ([...url.searchParams.keys()].some((key) => !allowed.has(key))) return null;
  const fromDate = url.searchParams.get("fromDate") ?? "";
  const toDate = url.searchParams.get("toDate") ?? "";
  if (
    (fromDate && !/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) ||
    (toDate && !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) ||
    (fromDate && toDate && fromDate > toDate)
  )
    return null;
  return { locationId, fromDate, toDate };
}

function parse(read: SavedStockQueryRead, now: number): Saved | null {
  try {
    if (!isCurrentDefaultRead(read, now)) return null;
    if (!read.page || !["/pos-price-list", "/price-list", "/sales-tools?tab=pricelist"].includes(read.page))
      return null;
    const filters = parsePriceListFilters(read);
    if (!filters) return null;
    const value: unknown = JSON.parse(read.body);
    if (!Array.isArray(value) || value.length > 100_000) return null;
    const rows: unknown[] = value;
    if (!rows.every(isRow)) return null;
    return { ...filters, rows, cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}

export function OfflinePosPriceList({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t, tNode } = useModuleTranslation(offlineWorkspaceCatalog);
  const saved = reads
    .map((read) => parse(read, now))
    .filter((value): value is Saved => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-pos-price-list-heading">
      <h2 id="offline-pos-price-list-heading" className="text-xl font-semibold">
        {t("offline-workspace.posPriceList")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("offline-workspace.savedReadOnlyPrice")}</p>
      {!saved.length ? (
        <p role="status">{t("offline-workspace.noAuthorizedLocationPrice")}</p>
      ) : (
        saved.map((capture) => (
          <section className="space-y-2" key={`${capture.locationId}:${capture.cachedAt}`}>
            <h3 className="font-medium">{tNode("offline-workspace.location", { locationId: capture.locationId })}</h3>
            <p className="text-sm text-muted-foreground">
              {tNode("offline-workspace.savedAtCapturesAre", {
                cachedAt: formatDateTime(capture.cachedAt),
                value:
                  capture.fromDate || capture.toDate
                    ? ` ${t("offline-workspace.salesWindowToHistory", { fromDate: capture.fromDate || t("offline-workspace.start"), toDate: capture.toDate || t("offline-workspace.present") })}`
                    : "",
              })}
            </p>
            <ErpListTable
              companyId={companyId}
              pageKey={`offline-pos-price-list-${capture.locationId}-${capture.cachedAt}`}
              scrollLabel={t("offline-workspace.savedPriceListFor", { locationId: capture.locationId })}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{t("offline-workspace.code")}</TableHead>
                  <TableHead>{t("offline-workspace.item")}</TableHead>
                  <TableHead>{t("offline-workspace.group")}</TableHead>
                  <TableHead>{t("offline-workspace.sellingPrice")}</TableHead>
                  <TableHead>{t("offline-workspace.quantity")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {capture.rows.map((row) => (
                  <TableRow key={row.stockItemId}>
                    <TableCell>{row.code}</TableCell>
                    <TableCell>{row.name}</TableCell>
                    <TableCell>{row.stockGroupName}</TableCell>
                    <TableCell>{row.sellingPrice ?? "—"}</TableCell>
                    <TableCell>{row.quantity}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          </section>
        ))
      )}
    </section>
  );
}
