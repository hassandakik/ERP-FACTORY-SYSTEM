import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseSavedInventoryRows, parseSavedLocationDirectory } from "./savedLocationDirectory";
import { API } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function OfflineLocationDirectory({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);

  const saved = reads
    .map((read) => parseSavedLocationDirectory(read, now))
    .filter((read) => read !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  const inventory = reads
    .map((read) => parseSavedInventoryRows(read, now, true))
    .filter((read) => read !== null)
    .filter((read) => {
      const requested = new URLSearchParams(window.location.search);
      requested.delete("tab");
      if (![...requested.keys()].length) return read.label === API.inventory.root.path;
      const expected = new URLSearchParams(requested);
      expected.sort();
      const actual = new URL(read.label, "https://offline.invalid");
      actual.searchParams.sort();
      return actual.pathname === API.inventory.root.path && actual.searchParams.toString() === expected.toString();
    })
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="flex flex-col gap-4 sm:p-4 md:p-6" aria-labelledby="offline-location-directory-heading">
      <InventoryByLocationSection />
      {!saved ? (
        <p role="status">{t("location-inventory.theInventoryByLocationDirectoryWasn")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("location-inventory.savedAt", { cachedAt: formatDateTime(saved.cachedAt) })}
          </p>
          {saved.locations.length === 0 ? (
            <p>{t("location-inventory.noLocationsInThisSavedDirectory")}</p>
          ) : (
            <ErpListTable
              companyId={companyId}
              pageKey="inventory-locations"
              scrollLabel={t("location-inventory.savedInventoryLocations")}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{t("location-inventory.code")}</TableHead>
                  <TableHead>{t("location-inventory.offlineLocationDirectory.location")}</TableHead>
                  <TableHead>{t("location-inventory.city")}</TableHead>
                  <TableHead>{t("location-inventory.state")}</TableHead>
                  <TableHead>{t("location-inventory.country")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {saved.locations.map((location) => (
                  <TableRow key={location.id}>
                    <TableCell className="font-mono font-medium">{location.code}</TableCell>
                    <TableCell>{location.name}</TableCell>
                    <TableCell>{location.city ?? "—"}</TableCell>
                    <TableCell>{location.state ?? "—"}</TableCell>
                    <TableCell>{location.country ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          )}
        </>
      )}
      <SavedInventoryRows inventory={inventory} companyId={companyId} />
    </section>
  );
}

function InventoryByLocationSection() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div>
      <h2 className="text-xl font-semibold" id="offline-location-directory-heading">
        {t("location-inventory.inventoryByLocation")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("location-inventory.savedLocationDirectoryAndCompleteStock")}</p>
    </div>
  );
}

function SavedInventoryRows({
  inventory,
  companyId,
}: {
  inventory: ReturnType<typeof parseSavedInventoryRows> | undefined;
  companyId: number;
}) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  return (
    <>
      {!inventory ? (
        <p role="status">{t("location-inventory.stockRowsWerenTSavedAs")}</p>
      ) : (
        <>
          <h3 className="text-lg font-semibold">{t("location-inventory.savedStockRows")}</h3>
          <p className="text-sm text-muted-foreground">
            {tNode("location-inventory.capturedIndependentlyAtPageOfNo", {
              cachedAt: formatDateTime(inventory.cachedAt),
              page: inventory.page,
              totalPages: inventory.totalPages,
            })}
          </p>
          {inventory.rows.length === 0 ? (
            <p>{t("location-inventory.noStockRowsInThisSaved")}</p>
          ) : (
            <ErpListTable
              companyId={companyId}
              pageKey="inventory-stock-rows"
              scrollLabel={t("location-inventory.savedInventoryStockRows")}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{t("location-inventory.offlineLocationDirectory.location")}</TableHead>
                  <TableHead>{t("location-inventory.code")}</TableHead>
                  <TableHead>{t("location-inventory.item")}</TableHead>
                  <TableHead>{t("location-inventory.group")}</TableHead>
                  <TableHead>{t("location-inventory.category")}</TableHead>
                  <TableHead>{t("location-inventory.quantity")}</TableHead>
                  <TableHead>{t("location-inventory.unit")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventory.rows.map((row) => (
                  <TableRow key={row.inventoryId}>
                    <TableCell>{row.locationName}</TableCell>
                    <TableCell className="font-mono font-medium">{row.stockItemCode}</TableCell>
                    <TableCell>{row.stockItemName}</TableCell>
                    <TableCell>{row.stockGroupName ?? "—"}</TableCell>
                    <TableCell>{row.categoryName ?? "—"}</TableCell>
                    <TableCell>{row.quantity}</TableCell>
                    <TableCell>{row.stockItemUom}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          )}
        </>
      )}
    </>
  );
}
