import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { parseCompleteSavedInventoryGeneration } from "@/pages/location-inventory/savedLocationDirectory";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
export function OfflineLocationStockSummary({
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

  const saved = parseCompleteSavedInventoryGeneration(reads, now);
  const locations = new Map<number, { name: string; quantity: number; items: Set<number>; units: Set<string> }>();
  for (const row of saved?.rows ?? []) {
    const v = locations.get(row.locationId) ?? {
      name: row.locationName,
      quantity: 0,
      items: new Set<number>(),
      units: new Set<string>(),
    };
    v.quantity += Number(row.quantity);
    v.items.add(row.stockItemId);
    v.units.add(row.stockItemUom);
    locations.set(row.locationId, v);
  }
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-location-summary-heading">
      <h2 id="offline-location-summary-heading" className="text-xl font-semibold">
        {t("saved.location.locationSummary")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("saved.location.summaryScope")}</p>
      {!saved ? (
        <p role="status">{t("saved.location.missingInventory")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("saved.location.captureScope", {
              cachedAt: formatDateTime(saved.cachedAt),
            })}
          </p>
          <ErpListTable
            companyId={companyId}
            pageKey="offline-location-summary"
            scrollLabel={mt("offline-workspace.savedLocationQuantities")}
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("saved.location.location")}</TableHead>
                <TableHead>{t("saved.location.items")}</TableHead>
                <TableHead>{t("saved.location.quantity")}</TableHead>
                <TableHead>{t("saved.location.units")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...locations.entries()]
                .sort(([, a], [, b]) => a.name.localeCompare(b.name))
                .map(([id, v]) => (
                  <TableRow key={id}>
                    <TableCell>{v.name}</TableCell>
                    <TableCell>{v.items.size}</TableCell>
                    <TableCell>{v.quantity}</TableCell>
                    <TableCell>{[...v.units].sort().join(", ")}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
