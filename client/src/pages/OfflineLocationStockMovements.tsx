import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Route = { locationId: number; stockItemId: number; year: number; month: number };
type Movement = {
  date: string;
  vchType: string;
  inwardQty: number;
  outwardQty: number;
  closingQty: number;
  isOpeningBalance?: boolean;
};
type SavedMovementMonth = Route & {
  itemCode: string;
  itemName: string;
  itemUom: string;
  locationCode: string;
  locationName: string;
  monthName: string;
  movements: Movement[];
  cachedAt: number;
};

const isDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};

export function parseOfflineLocationStockMovementRoute(path: string, search = ""): Route | null {
  if (search) return null;
  const match = /^\/locations\/(\d+)\/stock-items\/(\d+)\/vouchers\/(\d{4})\/(\d{1,2})$/.exec(path);
  if (!match) return null;
  const [, location, item, yearText, monthText] = match;
  const locationId = Number(location),
    stockItemId = Number(item),
    year = Number(yearText),
    month = Number(monthText);
  if (![locationId, stockItemId, year, month].every(Number.isSafeInteger) || locationId <= 0 || stockItemId <= 0)
    return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return { locationId, stockItemId, year, month };
}

function parseMovementDates(read: SavedStockQueryRead, route: Route) {
  const url = new URL(read.label, "https://offline.invalid");
  const apiPath = `${API.locations.list.path}/${route.locationId}/stock-items/${route.stockItemId}/vouchers/${route.year}/${route.month}`;
  if (url.origin !== "https://offline.invalid" || url.pathname !== apiPath || url.hash) return null;
  if ([...url.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key))) return null;
  const window = parseMovementWindow(url);
  if (!window) return null;
  const { startDate, endDate } = window;
  const monthStart = `${route.year}-${String(route.month).padStart(2, "0")}-01`;
  const monthEnd = new Date(Date.UTC(route.year, route.month, 0)).toISOString().slice(0, 10);
  if (startDate !== monthStart || endDate !== monthEnd) return null;
  return { monthStart, monthEnd };
}

function parseSaved(read: SavedStockQueryRead, route: Route, now: number): SavedMovementMonth | null {
  if (!isCurrentRead(read, route, now)) return null;
  try {
    const dates = parseMovementDates(read, route);
    if (!dates) return null;
    const { monthStart, monthEnd } = dates;
    const value = JSON.parse(read.body) as Record<string, unknown>;
    const item = value.stockItem as Record<string, unknown> | null;
    const location = value.location as Record<string, unknown> | null;
    if (
      !item ||
      !location ||
      item.id !== route.stockItemId ||
      location.id !== route.locationId ||
      value.year !== route.year ||
      value.month !== route.month ||
      typeof value.monthName !== "string" ||
      typeof item.code !== "string" ||
      typeof item.name !== "string" ||
      typeof item.uom !== "string" ||
      typeof location.code !== "string" ||
      typeof location.name !== "string" ||
      !Array.isArray(value.transactions)
    )
      return null;
    const movements = value.transactions as Array<Record<string, unknown>>;
    const valid = movements.every(
      (row) =>
        isDate(row.date) &&
        typeof row.vchType === "string" &&
        [row.inwardQty, row.outwardQty, row.closingQty].every(Number.isFinite) &&
        (row.isOpeningBalance === undefined || typeof row.isOpeningBalance === "boolean") &&
        row.date >= monthStart &&
        row.date <= monthEnd
    );
    if (!valid || movements.length > 10_000) return null;
    return {
      ...route,
      itemCode: item.code,
      itemName: item.name,
      itemUom: item.uom,
      locationCode: location.code,
      locationName: location.name,
      monthName: value.monthName,
      movements: movements as Movement[],
      cachedAt: read.cachedAt,
    };
  } catch {
    return null;
  }
}

export function OfflineLocationStockMovements({
  companyId,
  reads,
  now,
  route,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  route: Route;
}) {
  const { t, tNode } = useModuleTranslation(offlineWorkspaceCatalog);
  const saved = reads
    .map((read) => parseSaved(read, route, now))
    .filter((read) => read !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-location-movements-heading">
      <h2 id="offline-location-movements-heading" className="text-xl font-semibold">
        {t("offline-workspace.locationStockMovements")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("offline-workspace.savedQuantityOnlyMovement")}</p>
      {!saved ? (
        <p role="status">{t("offline-workspace.thisExactItemLocation")}</p>
      ) : (
        <>
          <p>
            {saved.itemName} ({saved.itemCode}) · {saved.locationName} ({saved.locationCode}) · {saved.monthName}{" "}
            {saved.year}
          </p>
          <p className="text-sm text-muted-foreground">
            {tNode("offline-workspace.savedAtThisResponse", { cachedAt: formatDateTime(saved.cachedAt) })}
          </p>
          <ErpListTable
            companyId={companyId}
            pageKey="offline-location-stock-movements"
            scrollLabel={t("offline-workspace.savedStockMovements")}
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("offline-workspace.date")}</TableHead>
                <TableHead>{t("offline-workspace.type")}</TableHead>
                <TableHead>{t("offline-workspace.in")}</TableHead>
                <TableHead>{t("offline-workspace.out")}</TableHead>
                <TableHead>{t("offline-workspace.closing")}</TableHead>
                <TableHead>{t("offline-workspace.unit")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.movements.map((row, index) => (
                <TableRow key={index}>
                  <TableCell>{row.date}</TableCell>
                  <TableCell>{row.isOpeningBalance ? t("offline-workspace.openingBalance") : row.vchType}</TableCell>
                  <TableCell>{row.inwardQty || "—"}</TableCell>
                  <TableCell>{row.outwardQty || "—"}</TableCell>
                  <TableCell>{row.closingQty}</TableCell>
                  <TableCell>{saved.itemUom}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}

function isCurrentRead(read: SavedStockQueryRead, route: Route, now: number) {
  if (
    read.page !==
    `/locations/${route.locationId}/stock-items/${route.stockItemId}/vouchers/${route.year}/${route.month}`
  )
    return false;
  if (read.expiresAt <= now || read.cachedAt > now || !Array.isArray(read.variants) || read.variants.length)
    return false;
  return true;
}

function parseMovementWindow(url: URL) {
  const startDate = url.searchParams.get("startDate"),
    endDate = url.searchParams.get("endDate");
  if (
    !isDate(startDate) ||
    !isDate(endDate) ||
    url.searchParams.getAll("startDate").length !== 1 ||
    url.searchParams.getAll("endDate").length !== 1
  )
    return null;
  return { startDate, endDate };
}
