import { ErrorText } from "@/components/error-help/ErrorText";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { Boxes, Coins, MapPin, Pencil } from "lucide-react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils";
import { type Location, type RetailCatalogOverview } from "./retailInventoryTypes";
import { AddRetailLocationButton } from "./AddRetailLocationButton";
import { RetailLocationManageDialog } from "./RetailLocationManageDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

const units = (value: number) => value.toLocaleString();

export function RetailInventoryOverview(props: {
  overview?: RetailCatalogOverview;
  locations: Location[];
  locationId: string;
  onLocation: (id: string) => void;
  loading: boolean;
  failed: boolean;
  companyId?: number;
  canManageLocations?: boolean;
}) {
  const { canManageLocations = false } = props;
  const { t } = useModuleTranslation(retailCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();

  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Location | null>(null);
  const [deleteMode, setDeleteMode] = useState(false);
  const close = () => {
    setEditing(null);
    setDeleteMode(false);
  };
  const mutation = useMutation({
    mutationFn: async (action: { location: Location; name: string } | { location: Location; remove: true }) => {
      if (!canManageLocations || !props.companyId) throw new Error(t("retail.locationManagementIsNot"));
      const path = `${API.locations.list.path}/${action.location.id}`;
      if ("remove" in action) await apiRequest("DELETE", path);
      else await apiRequest("PATCH", path, { name: action.name });
    },
    onSuccess: (_, action) => {
      const removed = "remove" in action;
      if (removed && props.locationId === String(action.location.id)) props.onLocation("");
      queryClient.setQueryData<Location[]>(["retail-locations", props.companyId], (previous) =>
        previous?.flatMap((location) => {
          if (location.id !== action.location.id) return [location];
          return "remove" in action ? [] : [{ ...location, name: action.name }];
        })
      );
      for (const key of [
        [API.locations.list.path],
        ["retail-locations", props.companyId],
        ["retail-catalog-facets", props.companyId],
        ["retail-catalog-navigation", props.companyId],
        ["retail-products"],
        ["retail-product"],
        ["retail-pos-items"],
        ["retail-transfer-options"],
        ["retail-sack-location-options", props.companyId],
        ["retail-sack-location-inventory", props.companyId],
      ]) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
      toast({ title: removed ? t("retail.locationDeleted") : t("retail.locationRenamed") });
      close();
    },
    onError: saveErrorToast(toast, { title: t("retail.location.error") }),
  });
  const metrics = [
    {
      label: t("retail.stockUnits"),
      value: props.overview && units(props.overview.stockUnits),
      icon: Boxes,
      tone: "text-warning-soft-foreground bg-warning-soft",
    },
    {
      label: t("retail.inventoryValueCost"),
      value: props.overview && formatDisplayUsd(props.overview.inventoryValue, 2),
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
      {props.failed && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("retail.retailInventoryOverview.inventorySummaryUnavailableUseRefreshTo")}
        </ErrorText>
      )}
      {renderRetailInventoryOverviewDiv(metrics, props.loading)}
      {renderRenameOrDeleteLocation({
        t,
        ...props,
        canManageLocations,
        formatDisplayUsd,
        setEditing,
        setDeleteMode,
      })}
      <RetailLocationManageDialog
        editing={editing}
        open={!!editing && canManageLocations}
        deleteMode={deleteMode}
        setDeleteMode={setDeleteMode}
        pending={mutation.isPending}
        onClose={close}
        onRename={(name) => (editing ? mutation.mutateAsync({ location: editing, name }) : Promise.resolve())}
        onDelete={() => (editing ? mutation.mutateAsync({ location: editing, remove: true }) : Promise.resolve())}
      />
    </section>
  );
}

function renderRenameOrDeleteLocation({
  t,
  companyId,
  locations,
  overview,
  locationId,
  onLocation,
  canManageLocations,
  formatDisplayUsd,
  setEditing,
  setDeleteMode,
}: LocationActions) {
  return (
    <div className="rounded-xl border bg-card p-3 sm:p-4">
      <LocationsHeading companyId={companyId} canManageLocations={canManageLocations} />
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[
          { id: 0, name: retailText("retail.allLocations"), code: retailText("retail.companyTotal") },
          ...locations,
        ].map((location) => {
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
                  {overview ? retailText("retail.valueUnits", { value: units(stock?.stockUnits ?? 0) }) : "—"}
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
                  aria-label={t("retail.inventory.manageLocation", {
                    name: location.name,
                    code: location.code,
                  })}
                  title={t("retail.inventory.renameOrDelete")}
                  data-testid={`manage-retail-location-${location.id}`}
                  onClick={() => {
                    setEditing(location);
                    setDeleteMode(false);
                  }}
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

function LocationsHeading({
  companyId,
  canManageLocations,
}: Pick<LocationActions, "companyId" | "canManageLocations">) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="mb-3 flex items-center gap-2">
      <MapPin className="h-4 w-4 text-primary" />
      <h2 className="font-semibold">{t("retail.retailInventoryOverview.inventoryByLocation")}</h2>
      {canManageLocations && <AddRetailLocationButton companyId={companyId} />}
    </div>
  );
}

function renderRetailInventoryOverviewDiv(
  metrics: { label: string; value: React.ReactNode; icon: typeof Boxes; tone: string }[],
  loading: boolean
) {
  return (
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
  );
}

type LocationActions = {
  t: ReturnType<
    typeof useModuleTranslation<
      typeof retailCatalog extends import("@/i18n/moduleCatalog").ModuleCatalog<infer K extends string> ? K : never
    >
  >["t"];
  companyId?: number;
  locations: Location[];
  overview?: RetailCatalogOverview;
  locationId: string;
  onLocation: (id: string) => void;
  canManageLocations: boolean;
  formatDisplayUsd: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string;
  setEditing: React.Dispatch<React.SetStateAction<Location | null>>;
  setDeleteMode: React.Dispatch<React.SetStateAction<boolean>>;
};
