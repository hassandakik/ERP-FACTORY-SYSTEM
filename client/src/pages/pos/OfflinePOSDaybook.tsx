import { useState } from "react";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

type Row = {
  voucherType: "Sales" | "Stock Transfer" | "StockTransfer" | "Transfer";
  voucherDate: string;
  totalAmount: string;
  currency: string | null;
  nativeZmwTotal: string | null;
  locationId: number;
  locationName: string | null;
  createdAt: string;
};
type Saved = { key: string; startDate: string; endDate: string; locationId: number; rows: Row[]; cachedAt: number };
const day = /^\d{4}-\d{2}-\d{2}$/;
const finiteText = (value: unknown) =>
  typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));

function parseDaybookFilters(read: SavedStockQueryRead) {
  const url = new URL(read.label, "https://offline.invalid");
  if (!validDaybookUrl(url)) return null;
  const startDate = url.searchParams.get("startDate") ?? "";
  const endDate = url.searchParams.get("endDate") ?? "";
  const locationId = Number(url.searchParams.get("locationId"));
  if (
    !day.test(startDate) ||
    !day.test(endDate) ||
    startDate > endDate ||
    !Number.isSafeInteger(locationId) ||
    locationId <= 0
  )
    return null;
  return { startDate, endDate, locationId };
}

function isSavedDaybookRow(value: unknown, startDate: string, endDate: string, locationId: number) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    ["Sales", "Stock Transfer", "StockTransfer", "Transfer"].includes(String(row.voucherType)) &&
    isDateInDaybookWindow(row.voucherDate, startDate, endDate) &&
    row.optional === false &&
    row.locationId === locationId &&
    validDaybookDetails(row)
  );
}

function validDaybookDetails(row: Record<string, unknown>) {
  return (
    finiteText(row.totalAmount) &&
    (row.currency === null || typeof row.currency === "string") &&
    validOptionalNativeAndLocation(row) &&
    typeof row.createdAt === "string" &&
    Number.isFinite(new Date(row.createdAt).getTime())
  );
}

function parseSaved(read: SavedStockQueryRead, now: number): Saved | null {
  if (!isValidDaybookRead(read, now)) return null;
  try {
    const filters = parseDaybookFilters(read);
    if (!filters) return null;
    const { startDate, endDate, locationId } = filters;
    const body = JSON.parse(read.body) as unknown;
    if (
      !Array.isArray(body) ||
      body.length > 100_000 ||
      !body.every((value) => isSavedDaybookRow(value, startDate, endDate, locationId))
    )
      return null;
    return {
      key: `${startDate}:${endDate}:${locationId}`,
      startDate,
      endDate,
      locationId,
      rows: body as Row[],
      cachedAt: read.cachedAt,
    };
  } catch {
    return null;
  }
}

const amount = (value: string) => formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function OfflinePOSDaybook({
  companyId,
  reads,
  now,
  requestedDate,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  requestedDate?: string | null;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const available = reads
    .map((read) => parseSaved(read, now))
    .filter((value): value is Saved => value !== null)
    .filter((value) => !requestedDate || (value.startDate === requestedDate && value.endDate === requestedDate))
    .sort((a, b) => b.cachedAt - a.cachedAt);
  const unique = new Map<string, Saved>();
  for (const saved of available) if (!unique.has(saved.key)) unique.set(saved.key, saved);
  const [key, setKey] = useState(() => available[0]?.key ?? "");
  const saved = unique.get(key);
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-pos-daybook-heading">
      <h2 id="offline-pos-daybook-heading" className="text-xl font-semibold">
        {t("pos.savedDaybook.posDaybook")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("pos.savedDaybook.salesScope")}</p>
      {requestedDate && <p>{tNode("pos.savedDaybook.requestedDate", { requestedDate })}</p>}
      {unique.size > 0 && (
        <label className="space-y-1 block">
          <span>{t("pos.savedDaybook.savedPeriod")}</span>
          <select
            className="w-full border rounded p-2 bg-background"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          >
            {[...unique.values()].map((item) => (
              <option value={item.key} key={item.key}>
                {t("pos.savedDaybook.periodOption", {
                  start: item.startDate,
                  end: item.endDate,
                  location: item.locationId,
                  date: formatDateTime(item.cachedAt),
                })}
              </option>
            ))}
          </select>
        </label>
      )}
      {!saved ? (
        <p role="status">{t("pos.savedDaybook.unavailable")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("pos.savedDaybook.savedScope", { cachedAt: formatDateTime(saved.cachedAt) })}
          </p>
          <p>{tNode("pos.savedDaybook.postedTransactions", { count: saved.rows.length })}</p>
          <SavedDaybookTable saved={saved} companyId={companyId} />
        </>
      )}
    </section>
  );
}

function validDaybookUrl(url: URL) {
  return !(
    url.origin !== "https://offline.invalid" ||
    url.pathname !== API.vouchers.root.path ||
    url.hash ||
    [...url.searchParams.keys()].some((key) => !["startDate", "endDate", "locationId"].includes(key)) ||
    url.searchParams.getAll("startDate").length !== 1 ||
    url.searchParams.getAll("endDate").length !== 1 ||
    url.searchParams.getAll("locationId").length !== 1
  );
}

function isDateInDaybookWindow(value: unknown, startDate: string, endDate: string) {
  return typeof value === "string" && day.test(value) && value >= startDate && value <= endDate;
}

function validOptionalNativeAndLocation(row: Record<string, unknown>) {
  return (
    (row.nativeZmwTotal === null || row.nativeZmwTotal === undefined || finiteText(row.nativeZmwTotal)) &&
    (row.locationName === null || row.locationName === undefined || typeof row.locationName === "string")
  );
}

function isValidDaybookRead(read: SavedStockQueryRead, now: number) {
  return !(
    read.page !== "/pos-daybook" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  );
}

function SavedDaybookTable({ saved, companyId }: { saved: Saved; companyId: number }) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <ErpListTable companyId={companyId} pageKey="offline-pos-daybook" scrollLabel={t("pos.savedPosDaybook")}>
      <TableHeader>
        <TableRow>
          <TableHead>{t("pos.savedDaybook.dateTime")}</TableHead>
          <TableHead>{t("pos.savedDaybook.type")}</TableHead>
          <TableHead>{t("pos.savedDaybook.location")}</TableHead>
          <TableHead>{t("pos.savedDaybook.amount")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {saved.rows.map((row, index) => (
          <TableRow key={`${row.createdAt}:${row.locationId}:${index}`}>
            <TableCell>{formatDateTime(row.createdAt)}</TableCell>
            <TableCell>{row.voucherType === "Sales" ? t("pos.sale") : t("pos.transfer")}</TableCell>
            <TableCell>{row.locationName || t("pos.location", { locationId: row.locationId })}</TableCell>
            <TableCell>
              {row.voucherType === "Sales"
                ? row.currency === "ZMW" && row.nativeZmwTotal
                  ? `${amount(row.nativeZmwTotal)} ZMW`
                  : `${amount(row.totalAmount)} ${row.currency || "USD"}`
                : "—"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </ErpListTable>
  );
}
