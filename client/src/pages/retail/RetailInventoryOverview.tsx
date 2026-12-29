import { ErrorText } from "@/components/error-help/ErrorText";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { Boxes, Wallet, Settings2, Pencil } from "lucide-react";
import { InventoryDisclosure } from "./InventoryDisclosure";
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
      tone: "text-primary bg-primary/10",
    },
    {
      label: t("retail.inventoryValueCost"),
      value: props.overview && formatDisplayUsd(props.overview.inventoryValue, 2),
      icon: Wallet,
      tone: "text-success-soft-foreground bg-success-soft",
    },
  ];
  return (
    <section
      className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3 sm:gap-5 sm:p-4"
      aria-label={t("retail.retailInventoryOverview.companyInventoryOverview")}
    >
      <span className="sr-only">{t("retail.retailInventoryOverview.allLocationsStockIncludesArchivedItems")}</span>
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
    <div className="flex min-w-0 flex-auto items-center gap-2 lg:border-s lg:ps-4">
      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
        {[
          { id: 0, name: retailText("retail.allLocations"), code: retailText("retail.companyTotal") },
          ...locations,
        ].map((location) => {
          const id = location.id === 0 ? "" : String(location.id);
          const stock =
            location.id === 0 ? overview : overview?.locations.find((entry) => entry.locationId === location.id);
          const isActive = locationId === id;
          return (
            <div key={location.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => onLocation(id)}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",

                  isActive
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "bg-background/50 hover:bg-muted"
                )}
              >
                <span className="block truncate text-sm font-semibold">{location.name}</span>
                <span className="sr-only">{location.code}</span>
                <span className="rounded-md bg-foreground/10 px-2 py-0.5 text-sm font-semibold tabular-nums">
                  {overview ? retailText("retail.valueUnits", { value: units(stock?.stockUnits ?? 0) }) : "—"}
                </span>
                <span className="sr-only">{overview ? formatDisplayUsd(stock?.inventoryValue ?? 0, 2) : "—"}</span>
              </button>
            </div>
          );
        })}
      </div>
      {canManageLocations && <LocationSettings {...{ companyId, locations, t, setEditing, setDeleteMode }} />}
    </div>
  );
}

function renderRetailInventoryOverviewDiv(
  metrics: { label: string; value: React.ReactNode; icon: typeof Boxes; tone: string }[],
  loading: boolean
) {
  return (
    <div className="flex flex-wrap gap-4 sm:gap-7">
      {metrics.map(({ label, value, icon: Icon, tone }) => (
        <div key={label} className="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-3">
          <span className={cn("row-span-2 inline-flex rounded-xl p-2.5", tone)}>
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
function LocationSettings({
  companyId,
  locations,
  t,
  setEditing,
  setDeleteMode,
}: Pick<LocationActions, "companyId" | "locations" | "t" | "setEditing" | "setDeleteMode">) {
  return (
    <InventoryDisclosure label={t("retail.retailInventoryOverview.inventoryByLocation")} icon={Settings2}>
      <AddRetailLocationButton companyId={companyId} />
      {locations.map((location) => (
        <Button
          key={location.id}
          type="button"
          variant="ghost"
          className="justify-start gap-2"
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
          {location.name}
        </Button>
      ))}
    </InventoryDisclosure>
  );
}
