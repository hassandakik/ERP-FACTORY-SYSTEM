import { Boxes, Coins, MapPin, Pencil } from "lucide-react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils";
import { type Location, type RetailCatalogOverview } from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

const units = (value: number) => value.toLocaleString();

type InventoryOverviewProps = {
  overview?: RetailCatalogOverview;
  locations: Location[];
  locationId: string;
  onLocation: (id: string) => void;
  loading: boolean;
  failed: boolean;
  companyId?: number;
  canManageLocations?: boolean;
};

function useRetailLocationManagement({
  companyId,
  canManageLocations,
  locationId,
  onLocation,
}: Pick<InventoryOverviewProps, "companyId" | "canManageLocations" | "locationId" | "onLocation">) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Location | null>(null);
  const [name, setName] = useState("");
  const [deleteMode, setDeleteMode] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const close = () => {
    setEditing(null);
    setDeleteMode(false);
    setConfirmation("");
  };
  const mutation = useMutation({
    mutationFn: async (action: { location: Location; name: string } | { location: Location; remove: true }) => {
      if (!canManageLocations || !companyId) throw new Error("Location management is not permitted.");
      const path = `/api/locations/${action.location.id}`;
      if ("remove" in action) await apiRequest("DELETE", path);
      else await apiRequest("PATCH", path, { name: action.name });
    },
    onSuccess: (_, action) => {
      const removed = "remove" in action;
      if (removed && locationId === String(action.location.id)) onLocation("");
      queryClient.setQueryData<Location[]>(["retail-locations", companyId], (previous) =>
        previous?.flatMap((location) => {
          if (location.id !== action.location.id) return [location];
          return "remove" in action ? [] : [{ ...location, name: action.name }];
        })
      );
      for (const key of [
        [API.locations.list.path],
        ["retail-locations", companyId],
        ["retail-catalog-facets", companyId],
        ["retail-catalog-navigation", companyId],
        ["retail-products"],
        ["retail-product"],
        ["retail-pos-items"],
        ["retail-transfer-options"],
        ["retail-sack-location-options", companyId],
        ["retail-sack-location-inventory", companyId],
      ]) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
      toast({ title: removed ? "Location deleted" : "Location renamed" });
      close();
    },
    onError: (error: Error) => {
      toast({ title: "Could not update location", description: error.message, variant: "destructive" });
    },
  });
  const startEditing = (location: Location) => {
    setEditing(location);
    setName(location.name);
    setDeleteMode(false);
    setConfirmation("");
  };
  return {
    editing,
    name,
    setName,
    deleteMode,
    setDeleteMode,
    confirmation,
    setConfirmation,
    close,
    mutation,
    startEditing,
  };
}

type LocationManagement = ReturnType<typeof useRetailLocationManagement>;

export function RetailInventoryOverview({
  overview,
  locations,
  locationId,
  onLocation,
  loading,
  failed,
  companyId,
  canManageLocations = false,
}: InventoryOverviewProps) {
  const { t } = useModuleTranslation(retailCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const management = useRetailLocationManagement({ companyId, canManageLocations, locationId, onLocation });
  const metrics = [
    {
      label: "Stock units",
      value: overview && units(overview.stockUnits),
      icon: Boxes,
      tone: "text-warning-soft-foreground bg-warning-soft",
    },
    {
      label: "Inventory value (cost)",
      value: overview && formatDisplayUsd(overview.inventoryValue, 2),
      icon: Coins,
      tone: "text-success-soft-foreground bg-success-soft",
    },
  ];
  return (
    <section className="space-y-3" aria-label={t("retail.retailInventoryOverview.companyInventoryOverview")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("retail.retailInventoryOverview.companyOverview")}
        </span>
        <span className="text-xs text-muted-foreground">
          {t("retail.retailInventoryOverview.allLocationsStockIncludesArchivedItems")}
        </span>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("retail.retailInventoryOverview.inventorySummaryUnavailableUseRefreshTo")}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {metrics.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="min-w-0 rounded-xl border bg-card p-3 sm:p-4">
            <span className={cn("mb-2 inline-flex rounded-lg p-2", tone)}>
              <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="break-words text-lg font-bold tabular-nums sm:text-2xl">{loading ? "…" : (value ?? "—")}</p>
          </div>
        ))}
      </div>
      <RetailLocationInventoryCards
        {...{ overview, locations, locationId, onLocation, canManageLocations }}
        startEditing={management.startEditing}
      />
      <RetailLocationManagementDialog management={management} canManageLocations={canManageLocations} />
    </section>
  );
}

function RetailLocationInventoryCards({
  overview,
  locations,
  locationId,
  onLocation,
  canManageLocations,
  startEditing,
}: Pick<InventoryOverviewProps, "overview" | "locations" | "locationId" | "onLocation" | "canManageLocations"> &
  Pick<LocationManagement, "startEditing">) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="rounded-xl border bg-card p-3 sm:p-4">
      <div className="mb-3 flex items-center gap-2">
        <MapPin className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">{t("retail.retailInventoryOverview.inventoryByLocation")}</h2>
      </div>
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[{ id: 0, name: "All locations", code: "Company total" }, ...locations].map((location) => {
          const id = location.id === 0 ? "" : String(location.id);
          const stock =
            location.id === 0 ? overview : overview?.locations.find((entry) => entry.locationId === location.id);
          const isActive = locationId === id;
          return (
            <div key={location.id} className="relative min-w-0">
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => onLocation(id)}
                className={cn(
                  "w-full min-w-0 rounded-lg border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  canManageLocations && location.id !== 0 && "pe-12",
                  isActive ? "border-primary bg-primary/10" : "bg-background/50 hover:bg-muted"
                )}
              >
                <span className="block truncate text-sm font-semibold">{location.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{location.code}</span>
                <span className="mt-2 block text-sm font-semibold tabular-nums">
                  {overview ? units(stock?.stockUnits ?? 0) + " units" : "—"}
                </span>
                <span className="block break-words text-xs font-medium tabular-nums text-success-soft-foreground">
                  {overview ? formatDisplayUsd(stock?.inventoryValue ?? 0, 2) : "—"}
                </span>
              </button>
              {canManageLocations && location.id !== 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute end-1 top-1 h-8 w-8"
                  aria-label={`Manage location ${location.name} (${location.code})`}
                  title="Rename or delete location"
                  data-testid={`manage-retail-location-${location.id}`}
                  onClick={() => startEditing(location)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RetailLocationManagementDialog({
  management,
  canManageLocations,
}: {
  management: LocationManagement;
  canManageLocations: boolean;
}) {
  const { editing, deleteMode, name, setName, confirmation, setConfirmation, close, mutation } = management;
  return (
    <Dialog
      open={!!editing && canManageLocations}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{deleteMode ? "Delete location" : "Manage location"}</DialogTitle>
          <DialogDescription>
            {editing?.name} ({editing?.code}).{" "}
            {deleteMode
              ? "Only empty locations can be deleted. Historical transactions are retained."
              : "Change the display name without changing the location code or stock."}
          </DialogDescription>
        </DialogHeader>
        {deleteMode ? (
          <div className="space-y-2">
            <label htmlFor="retail-location-delete-confirm" className="text-sm font-medium">
              Type DELETE to confirm
            </label>
            <Input
              id="retail-location-delete-confirm"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              disabled={mutation.isPending}
            />
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="retail-location-name" className="text-sm font-medium">
              Location name
            </label>
            <Input
              id="retail-location-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={mutation.isPending}
            />
          </div>
        )}
        <RetailLocationManagementFooter management={management} />
      </DialogContent>
    </Dialog>
  );
}

function RetailLocationManagementFooter({ management }: { management: LocationManagement }) {
  const { editing, deleteMode, setDeleteMode, confirmation, setConfirmation, name, mutation } = management;
  return (
    <DialogFooter className="gap-2 sm:justify-between">
      {deleteMode ? (
        <>
          <Button
            variant="outline"
            onClick={() => {
              setDeleteMode(false);
              setConfirmation("");
            }}
            disabled={mutation.isPending}
          >
            Back
          </Button>
          <Button
            variant="destructive"
            disabled={!editing || confirmation !== "DELETE" || mutation.isPending}
            onClick={() => {
              if (editing && confirmation === "DELETE") mutation.mutate({ location: editing, remove: true });
            }}
          >
            Delete location
          </Button>
        </>
      ) : (
        <>
          <Button variant="destructive" disabled={mutation.isPending} onClick={() => setDeleteMode(true)}>
            Delete location
          </Button>
          <Button
            disabled={!editing || !name.trim() || name.trim() === editing.name || mutation.isPending}
            onClick={() => {
              if (editing && name.trim()) mutation.mutate({ location: editing, name: name.trim() });
            }}
          >
            Save name
          </Button>
        </>
      )}
    </DialogFooter>
  );
}
