import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { Boxes, Coins, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { type Location, type RetailCatalogOverview } from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

const units = (value: number) => value.toLocaleString();

export function RetailInventoryOverview({
  overview,
  locations,
  locationId,
  onLocation,
  loading,
  failed,
}: {
  overview?: RetailCatalogOverview;
  locations: Location[];
  locationId: string;
  onLocation: (id: string) => void;
  loading: boolean;
  failed: boolean;
}) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const { t } = useModuleTranslation(retailCatalog);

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
      <RetailLocationInventoryCards {...{ overview, locations, locationId, onLocation }} />
    </section>
  );
}

function RetailLocationInventoryCards({
  overview,
  locations,
  locationId,
  onLocation,
}: {
  overview?: RetailCatalogOverview;
  locations: Location[];
  locationId: string;
  onLocation: (id: string) => void;
}) {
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
            <button
              key={location.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onLocation(id)}
              className={cn(
                "min-w-0 rounded-lg border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
          );
        })}
      </div>
    </div>
  );
}
