import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseCompleteSavedInventoryGeneration } from "@/pages/location-inventory/savedLocationDirectory";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
export function OfflineClosingStockSummary({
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
  const groups = new Map<string, { quantity: number; units: Set<string>; items: Set<number> }>();
  for (const row of saved?.rows ?? []) {
    const name = row.stockGroupName ?? "Ungrouped";
    const g = groups.get(name) ?? { quantity: 0, units: new Set<string>(), items: new Set<number>() };
    g.quantity += Number(row.quantity);
    g.units.add(row.stockItemUom);
    g.items.add(row.stockItemId);
    groups.set(name, g);
  }
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-closing-stock-heading">
      <h2 id="offline-closing-stock-heading" className="text-xl font-semibold">
        {t("saved.closeSummary.closingStockSummary")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("saved.closeSummary.summaryScope")}</p>
      {!saved ? (
        <p role="status">{t("saved.closeSummary.missingInventory")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("saved.closeSummary.captureScope", {
              cachedAt: formatDateTime(saved.cachedAt),
            })}
          </p>
          <ErpListTable
            companyId={companyId}
            pageKey="offline-closing-stock"
            scrollLabel={mt("offline-workspace.savedClosingStockQuantities")}
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("saved.closeSummary.group")}</TableHead>
                <TableHead>{t("saved.closeSummary.items")}</TableHead>
                <TableHead>{t("saved.closeSummary.quantity")}</TableHead>
                <TableHead>{t("saved.closeSummary.units")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...groups.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([name, g]) => (
                  <TableRow key={name}>
                    <TableCell>{name}</TableCell>
                    <TableCell>{g.items.size}</TableCell>
                    <TableCell>{g.quantity}</TableCell>
                    <TableCell>{[...g.units].sort().join(", ")}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
