import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { parseCompleteSavedInventoryGeneration } from "@/pages/location-inventory/savedLocationDirectory";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

export function parseOfflineClosingStockDetailRoute(path: string, search: string) {
  const match = /^\/closing-stock\/(\d+)$/.exec(path);
  if (!match) return null;
  const groupId = Number(match[1]);
  if (!Number.isSafeInteger(groupId) || groupId <= 0) return null;
  const params = new URLSearchParams(search);
  if ([...params.keys()].some((key) => key !== "name") || params.getAll("name").length > 1) return null;
  const requestedName = params.get("name")?.trim() ?? "";
  return { groupId, requestedName };
}

export function OfflineClosingStockDetail({
  companyId,
  reads,
  now,
  groupId,
  requestedName,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  groupId: number;
  requestedName: string;
}) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t } = useModuleTranslation(savedReportCatalog);

  const saved = parseCompleteSavedInventoryGeneration(reads, now);
  const groupRows = saved?.rows.filter((row) => row.stockGroupId === groupId) ?? [];
  const groupNames = new Set(groupRows.map((row) => row.stockGroupName).filter((name): name is string => !!name));
  const groupName = groupNames.size === 1 ? [...groupNames][0] : "";
  const exactGroup = !!saved && !!groupName && (!requestedName || requestedName === groupName);
  const items = new Map<
    number,
    { code: string; name: string; quantity: number; unit: string; category: string | null }
  >();
  if (exactGroup) {
    for (const row of groupRows) {
      const existing = items.get(row.stockItemId);
      const matchesExistingCodeStockCode = () =>
        existing &&
        (existing.code !== row.stockItemCode ||
          existing.name !== row.stockItemName ||
          existing.unit !== row.stockItemUom ||
          existing.category !== row.categoryName);
      if (matchesExistingCodeStockCode()) {
        items.clear();
        break;
      }
      items.set(row.stockItemId, {
        code: row.stockItemCode,
        name: row.stockItemName,
        quantity: (existing?.quantity ?? 0) + Number(row.quantity),
        unit: row.stockItemUom,
        category: row.categoryName,
      });
    }
  }
  const available = exactGroup && items.size > 0;
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-closing-stock-detail-heading">
      <h2 id="offline-closing-stock-detail-heading" className="text-xl font-semibold">
        {available ? groupName : mt("offline-workspace.closingStockItems")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("saved.closeDetail.itemScope")}</p>
      {!available ? (
        <p role="status">{t("saved.closeDetail.groupUnavailable")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {t("saved.closeDetail.captureScope", { cachedAt: formatDateTime(saved.cachedAt) })}
          </p>
          <SavedClosingStockTable companyId={companyId} items={items} />
        </>
      )}
    </section>
  );
}

function SavedClosingStockTable({
  companyId,
  items,
}: {
  companyId: number;
  items: Map<number, { code: string; name: string; quantity: number; unit: string; category: string | null }>;
}) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t } = useModuleTranslation(savedReportCatalog);
  return (
    <ErpListTable
      companyId={companyId}
      pageKey="offline-closing-stock-detail"
      scrollLabel={mt("offline-workspace.savedStockItems")}
    >
      <TableHeader>
        <TableRow>
          <TableHead>{t("saved.closeDetail.code")}</TableHead>
          <TableHead>{t("saved.closeDetail.item")}</TableHead>
          <TableHead>{t("saved.closeDetail.category")}</TableHead>
          <TableHead>{t("saved.closeDetail.quantity")}</TableHead>
          <TableHead>{t("saved.closeDetail.unit")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {[...items.entries()]
          .sort(([, a], [, b]) => a.name.localeCompare(b.name))
          .map(([id, item]) => (
            <TableRow key={id}>
              <TableCell>{item.code}</TableCell>
              <TableCell>{item.name}</TableCell>
              <TableCell>{item.category ?? "—"}</TableCell>
              <TableCell>{item.quantity}</TableCell>
              <TableCell>{item.unit}</TableCell>
            </TableRow>
          ))}
      </TableBody>
    </ErpListTable>
  );
}
