import type { Location } from "@/pages/factory/factorylocationinventory/types";
import "./FactoryLocationInventoryRedesign.css";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, Pencil, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { RenameLocationDialog } from "../factory-location-inventory/dialogs/RenameLocationDialog";
import type { useFactoryLocationInventory } from "./FactoryLocationInventoryModel";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { activationProps } from "@/lib/keyboardActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;

export function FactoryLocationInventoryLocationView({ inventory }: { inventory: FactoryLocationInventoryModel }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const { toast } = useToast();
  const {
    canChangeExistingRecords,
    filteredLocations,
    handleLocationClick,
    hideAvgCost,
    hideSellingPrice,
    locationSearch,
    locations,
    locationsLoading,
    openRenameDialog,
    renameDialogOpen,
    renameInput,
    renameLocationMutation,
    renamingLocation,
    setLocationSearch,
    setRenameDialogOpen,
    setRenameInput,
  } = inventory;
  return (
    <div className="factory-location-inventory inventory-location-view p-4 md:p-6 w-full space-y-6">
      {/* Header */}
      <PageHeader title={t("factory-stock.locationInventory")} subtitle={t("factory-stock.ownedInventoryByLocation")}>
        <ExportButton
          size="sm"
          className="inventory-export-button"
          label={t("factory-stock.exportExcelAllLocations")}
          onClick={voidAsync(async () => {
            const p = new URLSearchParams({ view: "book" });
            if (hideAvgCost) p.set("includeCost", "0");
            if (hideSellingPrice) p.set("includeSellPrice", "0");
            const qs = p.toString();
            try {
              await downloadFromUrl(`/api/factory/location-inventory/export/all${qs ? "?" + qs : ""}`, {
                fileName: exportFileName("location inventory all", "xlsx"),
              });
            } catch (error) {
              toast({
                title: t("factory-stock.exportFailed"),
                description: error instanceof Error ? error.message : t("factory-stock.pleaseTryAgain"),
                variant: "destructive",
              });
            }
          })}
          data-testid="button-export-all-locations"
        />
      </PageHeader>

      {/* Location selector */}
      <div className="inventory-location-shell rounded-2xl border bg-card/30 overflow-hidden">
        <div className="border-b px-4 py-3 sm:px-5">
          <div className="inventory-selector-label flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <MapPin className="h-3.5 w-3.5" />
            {t("factory-stock.selectLocation2")}
          </div>
        </div>
        <div className="border-b px-4 py-4 sm:px-5">
          <LocationInventorySection locations={locations} />
          <div className="relative mt-4 w-full sm:max-w-sm">
            <SearchField
              placeholder={t("factory-stock.searchLocations")}
              value={locationSearch}
              onValueChange={setLocationSearch}
              className="inventory-search-input h-9 text-sm"
              data-testid="input-search-locations"
              showClear={false}
              clearOnEscape={false}
            />
          </div>
        </div>
        <div className="p-4 sm:p-5">
          {locationsLoading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Skeleton key={i} className="h-20 w-full rounded-xl" />
              ))}
            </div>
          ) : locations.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <MapPin className="h-8 w-8 mx-auto mb-2 opacity-30" />
              {t("factory-stock.noLocationsFound")}
            </div>
          ) : filteredLocations.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground text-sm">
              {t("factory-stock.noLocationsMatchYour")}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredLocations.map((location) => (
                <div
                  key={location.id}
                  className="inventory-location-card group relative flex min-h-[90px] cursor-pointer items-center gap-3 rounded-xl border bg-background px-3.5 py-3 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                  {...activationProps(() => handleLocationClick(location), { role: null })}
                  data-testid={`row-location-${location.id}`}
                >
                  <div className="inventory-location-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold leading-snug">{location.name}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {t("factory-stock.tapToViewInventory")}
                    </span>
                  </div>
                  {canChangeExistingRecords && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0 text-muted-foreground opacity-70 hover:text-foreground"
                      onClick={(e) => openRenameDialog(location, e)}
                      data-testid={`button-rename-location-${location.id}`}
                      title={t("factory-stock.renameLocation")}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <ChevronRight className="inventory-location-chevron h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground rtl:-scale-x-100" />
                </div>
              ))}
            </div>
          )}

          {!locationsLoading && filteredLocations.length > 0 && (
            <div className="mt-3 text-xs text-muted-foreground">
              {tNode("factory-stock.ofLocations", { count: locations.length, count2: filteredLocations.length })}
            </div>
          )}
        </div>
      </div>

      <RenameLocationDialog
        renameDialogOpen={renameDialogOpen}
        renameInput={renameInput}
        renameLocationMutation={renameLocationMutation}
        renamingLocation={renamingLocation}
        setRenameDialogOpen={setRenameDialogOpen}
        setRenameInput={setRenameInput}
      />
    </div>
  );
}

function LocationInventorySection({ locations }: { locations: Location[] }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div>
      <div className="inventory-selector-title text-lg font-semibold tracking-tight">
        {t("factory-stock.locationInventory")}
      </div>
      <p className="text-xs text-muted-foreground mt-0.5">
        {tNode("factory-stock.locationsAvailable", { count: locations.length })}
      </p>
    </div>
  );
}
