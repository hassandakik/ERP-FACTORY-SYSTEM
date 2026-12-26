import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { isRecord } from "@shared/typeGuards";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Quantity = { quantity: number };
type Group = { id: number; code: string; name: string; itemCount: number; opening: Quantity; closing: Quantity };
type Item = { id: number; code: string; name: string; uom: string; opening: Quantity; closing: Quantity };
type DetailRoute = { groupId: number; requestedName: string };
type PreparedScope = { companyId: number; locationIds: number[]; capturedAt: string; revision: string };
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const quantity = (value: number) => formatNumber(value, { maximumFractionDigits: 3 });

export function parseOfflineOpeningStockDetailRoute(path: string, search: string): DetailRoute | null {
  const match = /^\/opening-stock\/(\d+)$/.exec(path);
  if (!match) return null;
  const groupId = Number(match[1]);
  const params = new URLSearchParams(search);
  if ([...params.keys()].some((key) => key !== "name") || params.getAll("name").length > 1) return null;
  return Number.isSafeInteger(groupId) && groupId > 0
    ? { groupId, requestedName: (params.get("name") ?? "").slice(0, 500) }
    : null;
}

function common(read: SavedStockQueryRead, page: string, api: string, now: number) {
  if (
    read.page !== page ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (url.origin !== "https://offline.invalid" || url.pathname !== api || url.hash || url.search) return null;
  return JSON.parse(read.body) as Record<string, unknown>;
}

function validQuantity(value: unknown): value is Quantity {
  return (
    !!value && typeof value === "object" && !Array.isArray(value) && finite((value as Record<string, unknown>).quantity)
  );
}

function isGroup(row: unknown): row is Group {
  return (
    isRecord(row) &&
    Number.isSafeInteger(row.id) &&
    Number(row.id) > 0 &&
    typeof row.code === "string" &&
    typeof row.name === "string" &&
    Number.isSafeInteger(row.itemCount) &&
    validQuantity(row.opening) &&
    validQuantity(row.closing)
  );
}

function isItem(row: unknown): row is Item {
  return (
    isRecord(row) &&
    Number.isSafeInteger(row.id) &&
    Number(row.id) > 0 &&
    typeof row.code === "string" &&
    typeof row.name === "string" &&
    typeof row.uom === "string" &&
    validQuantity(row.opening) &&
    validQuantity(row.closing)
  );
}

function preparedScope(value: unknown, companyId: number): PreparedScope | null | false {
  if (value === undefined) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const scope = value as Record<string, unknown>;
  if (
    scope.basisVersion !== "opening-stock-atomic-v1" ||
    scope.companyId !== companyId ||
    scope.complete !== true ||
    typeof scope.capturedAt !== "string" ||
    !Number.isFinite(Date.parse(scope.capturedAt)) ||
    typeof scope.revision !== "string" ||
    !scope.revision ||
    !Array.isArray(scope.locationIds) ||
    scope.locationIds.length < 1 ||
    scope.locationIds.length > 100 ||
    scope.locationIds.some((id) => !Number.isSafeInteger(id) || Number(id) <= 0) ||
    new Set(scope.locationIds).size !== scope.locationIds.length
  )
    return false;
  return {
    companyId,
    locationIds: scope.locationIds as number[],
    capturedAt: scope.capturedAt,
    revision: scope.revision,
  };
}

function summary(read: SavedStockQueryRead, now: number, companyId: number) {
  try {
    const value = common(read, "/opening-stock", API.reports.openingStockSummary.path, now);
    if (!value || !Array.isArray(value.stockGroups) || value.stockGroups.length > 100_000) return null;
    const groups: unknown[] = value.stockGroups;
    if (!groups.every(isGroup)) return null;
    const filters = value.filters as Record<string, unknown> | null;
    if (!filters || filters.locationId !== null) return null;
    const scope = preparedScope(value.offlineScope, companyId);
    if (scope === false) return null;
    return { groups, cachedAt: read.cachedAt, scope };
  } catch {
    return null;
  }
}

function detail(
  read: SavedStockQueryRead,
  route: DetailRoute,
  now: number,
  companyId: number,
  reads: readonly SavedStockQueryRead[]
) {
  try {
    const page = `/opening-stock/${route.groupId}`;
    const api = `${API.reports.openingStockSummary.path}/${route.groupId}/items`;
    const value = common(read, page, api, now);
    const group = value?.stockGroup as Record<string, unknown> | null;
    if (
      !value ||
      !group ||
      group.id !== route.groupId ||
      typeof group.code !== "string" ||
      typeof group.name !== "string" ||
      !Array.isArray(value.items) ||
      value.items.length > 100_000
    )
      return null;
    const items: unknown[] = value.items;
    if (!items.every(isItem)) return null;
    const scope = preparedScope(value.offlineScope, companyId);
    if (scope === false) return null;
    if (scope) {
      const matchingSummary = reads
        .map((candidate) => summary(candidate, now, companyId))
        .find(
          (candidate) =>
            candidate?.scope?.revision === scope.revision &&
            JSON.stringify(candidate.scope.locationIds) === JSON.stringify(scope.locationIds)
        );
      if (!matchingSummary) return null;
    }
    return {
      group: group as { id: number; code: string; name: string },
      items,
      cachedAt: read.cachedAt,
      scope,
    };
  } catch {
    return null;
  }
}

export function OfflineOpeningStockSummary({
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

  const saved = reads
    .map((read) => summary(read, now, companyId))
    .filter((value) => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-opening-stock-heading">
      <h2 id="offline-opening-stock-heading" className="text-xl font-semibold">
        {t("saved.opening.openingStockSummary")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("saved.opening.quantityScope")}</p>
      {!saved ? (
        <p role="status">{t("saved.opening.missingSummary")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("saved.opening.savedAt", { cachedAt: formatDateTime(saved.cachedAt) })}
            {saved.scope
              ? ` ${mt("offline-workspace.locationsCaptureRevision", { locationIds: saved.scope.locationIds.join(", "), revision: saved.scope.revision })}`
              : ""}{" "}
            {t("saved.opening.noGroupMerge")}
          </p>
          <ErpListTable
            companyId={companyId}
            pageKey="offline-opening-stock"
            scrollLabel={mt("offline-workspace.savedOpeningStockGroups")}
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("saved.opening.group")}</TableHead>
                <TableHead>{t("saved.opening.items")}</TableHead>
                <TableHead>{t("saved.opening.openingQuantity")}</TableHead>
                <TableHead>{t("saved.opening.closingQuantity")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.groups.map((group) => (
                <TableRow key={group.id}>
                  <TableCell>
                    {group.name} ({group.code})
                  </TableCell>
                  <TableCell>{group.itemCount}</TableCell>
                  <TableCell>{quantity(group.opening.quantity)}</TableCell>
                  <TableCell>{quantity(group.closing.quantity)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}

export function OfflineOpeningStockDetail({
  companyId,
  reads,
  now,
  route,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  route: DetailRoute;
}) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const saved = reads
    .map((read) => detail(read, route, now, companyId, reads))
    .filter((value) => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-opening-stock-detail-heading">
      <h2 id="offline-opening-stock-detail-heading" className="text-xl font-semibold">
        {t("saved.opening.openingStockDetail")}
      </h2>
      {!saved ? (
        <p role="status">{t("saved.opening.missingItems")}</p>
      ) : (
        <>
          <p>
            {saved.group.name} ({saved.group.code})
          </p>
          <p className="text-sm text-muted-foreground">
            {tNode("saved.opening.savedScope", {
              cachedAt: formatDateTime(saved.cachedAt),
            })}
            {saved.scope
              ? ` ${mt("offline-workspace.locationsCaptureRevision", { locationIds: saved.scope.locationIds.join(", "), revision: saved.scope.revision })}`
              : ""}{" "}
            {t("saved.opening.noRowsMerge")}
          </p>
          <ErpListTable
            companyId={companyId}
            pageKey="offline-opening-stock-detail"
            scrollLabel={mt("offline-workspace.savedOpeningStockItems")}
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("saved.opening.item")}</TableHead>
                <TableHead>{t("saved.opening.unit")}</TableHead>
                <TableHead>{t("saved.opening.openingQuantity")}</TableHead>
                <TableHead>{t("saved.opening.closingQuantity")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    {item.name} ({item.code})
                  </TableCell>
                  <TableCell>{item.uom}</TableCell>
                  <TableCell>{quantity(item.opening.quantity)}</TableCell>
                  <TableCell>{quantity(item.closing.quantity)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
