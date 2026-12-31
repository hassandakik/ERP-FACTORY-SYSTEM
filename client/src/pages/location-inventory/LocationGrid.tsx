import { useState } from "react";
import { searchAny } from "@shared/searchNormalization";
import { Warehouse, Pencil, ArrowUpRight, LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { LocationListTable, type LocationAction, type NegativeItemsByLocation } from "./LocationListTable";
import { WhatsappGroupButton } from "./WhatsappGroupButton";
import type { InventoryLocation as Location } from "./locationInventoryTypes";
import type { AuthMe } from "@shared/apiTypes";
import { SearchField } from "@/components/ui/search-field";
import { activationProps } from "@/lib/keyboardActivation";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

interface LocationGridProps {
  locations: Location[];
  locationsLoading: boolean;
  selectedLocationLocal: Location | null;
  setSelectedLocationLocal: (loc: Location | null) => void;
  locationSearchTerm: string;
  setLocationSearchTerm: (s: string) => void;
  posUser?: AuthMe;
  canManageWhatsapp?: boolean;
  openRenameDialog?: LocationAction;
  openWaGroupDialog?: LocationAction;
  negativeItems?: NegativeItemsByLocation;
}

export function LocationGrid({
  locations,
  locationsLoading,
  selectedLocationLocal,
  setSelectedLocationLocal,
  locationSearchTerm,
  setLocationSearchTerm,
  posUser,
  canManageWhatsapp = false,
  openRenameDialog,
  openWaGroupDialog,
  negativeItems,
}: LocationGridProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);

  const [layout, setLayout] = useState<"grid" | "list">("list");
  const filteredLocations = locations.filter((loc) => {
    if (!locationSearchTerm) return true;
    return searchAny(locationSearchTerm, loc.name, loc.code);
  });

  if (selectedLocationLocal) return null;

  const open = (loc: Location) => setSelectedLocationLocal(loc);
  const rename = posUser ? undefined : openRenameDialog;
  const whatsapp = !posUser && canManageWhatsapp ? openWaGroupDialog : undefined;

  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div>
          <h3 className="text-sm font-semibold sm:text-base">{t("location-inventory.yourLocations")}</h3>
          <p className="text-xs text-muted-foreground">
            {locationsLoading
              ? t("location-inventory.loadingLocations")
              : t("location-inventory.ofLocations", {
                  count: locations.length,
                  count2: filteredLocations.length,
                  count3: locations.length,
                })}
          </p>
        </div>
        <LocationSearchControls {...{ locationSearchTerm, setLocationSearchTerm, layout, setLayout }} />
      </div>
      {locationsLoading ? (
        <div className="space-y-2 p-4 pt-0">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : filteredLocations.length === 0 ? (
        <EmptyState
          className="rounded-none border-0 border-t"
          title={
            locationSearchTerm ? t("location-inventory.noLocationsMatchYour") : t("location-inventory.noLocationsFound")
          }
        />
      ) : layout === "list" ? (
        <LocationListTable
          locations={filteredLocations}
          negativeItems={negativeItems}
          showStatus={!posUser}
          onOpen={open}
          onRename={rename}
          onWhatsapp={whatsapp}
        />
      ) : (
        <div className="grid gap-3 border-t p-3 sm:grid-cols-2 sm:p-4 xl:grid-cols-3">
          {filteredLocations.map((loc) => (
            <LocationCard key={loc.id} loc={loc} onOpen={open} onRename={rename} onWhatsapp={whatsapp} />
          ))}
        </div>
      )}
    </section>
  );
}

function LocationCard({
  loc,
  onOpen,
  onRename,
  onWhatsapp,
}: {
  loc: Location;
  onOpen: (loc: Location) => void;
  onRename?: LocationAction;
  onWhatsapp?: LocationAction;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div
      {...activationProps(() => onOpen(loc), { role: null })}
      className="cursor-pointer rounded-xl border border-primary/20 bg-primary/5 p-4 transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      data-testid={`card-location-${loc.id}`}
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Warehouse className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="min-w-0 truncate text-sm font-semibold sm:text-base">{loc.name}</p>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        {/* The card's one keyboard target; the rename/WhatsApp buttons sit beside it, not inside it. */}
        <Button
          variant="outline"
          size="sm"
          aria-label={t("location-inventory.openInventoryFor", { name: loc.name })}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(loc);
          }}
        >
          {t("location-inventory.openInventory")} <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
        </Button>
        <div className="flex items-center gap-1">
          {onRename && (
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation();
                onRename(loc, e);
              }}
              title={t("location-inventory.edit", { name: loc.name })}
              aria-label={t("location-inventory.edit", { name: loc.name })}
              data-testid={`button-rename-${loc.id}`}
            >
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          {onWhatsapp && <WhatsappGroupButton loc={loc} openWaGroupDialog={onWhatsapp} />}
        </div>
      </div>
    </div>
  );
}

function LocationSearchControls({
  locationSearchTerm,
  setLocationSearchTerm,
  layout,
  setLayout,
}: Pick<LocationGridProps, "locationSearchTerm" | "setLocationSearchTerm"> & {
  layout: "grid" | "list";
  setLayout: (value: "grid" | "list") => void;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
      <SearchField
        wrapperClassName="min-w-0 flex-1 sm:w-72 lg:w-80"
        className="h-10"
        placeholder={t("location-inventory.searchLocations")}
        aria-label={t("location-inventory.searchInventoryLocations")}
        value={locationSearchTerm}
        onValueChange={setLocationSearchTerm}
        data-testid="input-location-search"
      />
      <ToggleGroup className="shrink-0" aria-label={t("location-inventory.locationLayout")}>
        <ToggleGroupItem
          pressed={layout === "grid"}
          onClick={() => setLayout("grid")}
          title={t("location-inventory.gridView")}
          aria-label={t("location-inventory.gridView")}
          data-testid="button-locations-grid-view"
        >
          <LayoutGrid className="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem
          pressed={layout === "list"}
          onClick={() => setLayout("list")}
          title={t("location-inventory.listView")}
          aria-label={t("location-inventory.listView")}
          data-testid="button-locations-list-view"
        >
          <List className="h-4 w-4" />
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
