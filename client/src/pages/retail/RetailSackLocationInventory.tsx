import { retailFilterActions, retailFilterPanel } from "./RetailReportPresentation";
import { Button } from "@/components/ui/button";
import {
  useLocationInventory,
  url,
  type InventoryProps,
  type LocationInventoryView,
} from "./useRetailSackLocationInventory";
import { InventoryResults } from "./RetailSackLocationResults";
import { StockFilters, SackSelectionFilter } from "./RetailSackLocationFilters";
import { SackReportExcelButton } from "./SackReportExcelButton";
import { RetailSackOffloadDialog } from "./RetailSackOffloadDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
export function RetailSackLocationInventory(props: InventoryProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const view = useLocationInventory(props);
  const {
    companyId,
    locations,
    active,
    canOffload,
    clear,
    setSelectedSacks,
    offloadIds,
    setOffloadIds,
    apply,
    changed,
  } = view;
  if (!active) return null;
  return (
    <section
      className="min-w-0 space-y-4"
      aria-label={t("retail.retailSackLocationInventory.exactSackLocationInventory")}
    >
      <InventoryHeader view={view} />
      <div className={retailFilterPanel}>
        <StockFilters view={view} />
        <SackSelectionFilter view={view} />
        <div className={retailFilterActions}>
          <Button onClick={apply}>{t("retail.retailSackLocationInventory.applyFilters")}</Button>
          <Button variant="outline" onClick={clear}>
            {t("retail.retailSackLocationInventory.clearFilters")}
          </Button>
          {changed && (
            <span className="self-center text-xs text-muted-foreground">
              {t("retail.retailSackLocationInventory.unappliedFilterChanges")}
            </span>
          )}
        </div>
      </div>
      <InventoryResults view={view} />
      {offloadIds.length > 0 && (canOffload || offloadIds.length === 1) && (
        <RetailSackOffloadDialog
          key={offloadIds.join(",")}
          companyId={companyId}
          sackIds={offloadIds}
          locations={locations}
          onClose={() => setOffloadIds([])}
          onComplete={() => setSelectedSacks([])}
        />
      )}
      <p className="text-xs text-muted-foreground">
        {t("retail.retailSackLocationInventory.thisViewReportsRecordedBatchProvenance")}
      </p>
    </section>
  );
}

function InventoryHeader({ view }: { view: LocationInventoryView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { companyId, applied, excelAccess, inventory, onBack, data } = view;

  return (
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">{t("retail.retailSackLocationInventory.locationInventoryBySack")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("retail.retailSackLocationInventory.exactTrackedBatchQuantitiesAndOriginal")}
        </p>
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <SackReportExcelButton
          companyId={companyId}
          path={url + "/export?" + applied}
          subject="sack location inventory"
          allowed={excelAccess.allowed}
          disabled={!data?.total || inventory.isFetching || inventory.isError}
        />
        <Button variant="outline" onClick={() => void inventory.refetch()} disabled={inventory.isFetching}>
          {t("retail.retailSackLocationInventory.refresh")}
        </Button>
        <Button variant="outline" onClick={onBack}>
          {t("retail.retailSackLocationInventory.allProductInventory")}
        </Button>
      </div>
    </div>
  );
}
