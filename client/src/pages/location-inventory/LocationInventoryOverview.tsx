// No location open: the Locations heading, its actions and the location cards.
import { AlertCircle, Globe, Plus } from "lucide-react";
import type { AuthMe } from "@shared/apiTypes";
import { Button } from "@/components/ui/button";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { API } from "@/lib/api/endpoints";
import { LocationGrid } from "./LocationGrid";
import type { LocationDirectory, LocationRecordActions, LocationSelection } from "./locationInventoryFeatureTypes";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export interface LocationInventoryOverviewProps {
  posUser: AuthMe | undefined;
  selection: Pick<
    LocationSelection,
    | "location"
    | "showNegativeStock"
    | "setShowNegativeStock"
    | "setShowAllStock"
    | "selectLocation"
    | "locationSearchTerm"
    | "setLocationSearchTerm"
  >;
  directory: Pick<LocationDirectory, "locations" | "locationsLoading">;
  actions: Pick<
    LocationRecordActions,
    "canChangeExistingRecords" | "canManageWhatsapp" | "openRenameDialog" | "openWaGroupDialog"
  >;
  openCreateLocation: () => void;
}

export function LocationInventoryOverview({
  posUser,
  selection,
  directory,
  actions,
  openCreateLocation,
}: LocationInventoryOverviewProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { canCreate } = useExistingRecordChangeAccess();
  const { showNegativeStock, setShowNegativeStock } = selection;
  const canChange = actions.canChangeExistingRecords;
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 border-s-4 border-violet-500 ps-3">
          <SectionHeading>{t("location-inventory.locations")}</SectionHeading>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
            {t("location-inventory.yourInventoryLocations")}
          </p>
        </div>
        {!posUser && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={showNegativeStock ? "destructive" : "outline"}
              className="gap-2"
              onClick={() => setShowNegativeStock(!showNegativeStock)}
              data-testid="button-negative-stock"
            >
              <AlertCircle className="h-4 w-4" /> {t("location-inventory.negativeStock")}
            </Button>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => selection.setShowAllStock(true)}
              data-testid="button-view-all-stock"
            >
              <Globe className="h-4 w-4" /> {t("location-inventory.viewAllStock")}
            </Button>
            {canCreate("POST", API.locations.list.path) && (
              <Button className="gap-2" onClick={openCreateLocation} data-testid="button-create-location">
                <Plus className="h-4 w-4" /> {t("location-inventory.addLocation")}
              </Button>
            )}
          </div>
        )}
      </div>
      <LocationGrid
        locations={directory.locations}
        locationsLoading={directory.locationsLoading}
        selectedLocationLocal={selection.location}
        setSelectedLocationLocal={selection.selectLocation}
        locationSearchTerm={selection.locationSearchTerm}
        setLocationSearchTerm={selection.setLocationSearchTerm}
        posUser={posUser}
        canManageWhatsapp={actions.canManageWhatsapp && canChange}
        openRenameDialog={canChange ? actions.openRenameDialog : undefined}
        openWaGroupDialog={canChange ? actions.openWaGroupDialog : undefined}
      />
    </>
  );
}
