import { Boxes, Coins, Layers, MapPin, Package } from "lucide-react";
import { cn } from "@/lib/utils";
import { money, type Location, type RetailCatalogOverview } from "./retailInventoryTypes";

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
  const metrics = [
    { label: "Active products", value: overview && units(overview.productCount), icon: Package, tone: "text-blue-500 bg-blue-500/10" },
    { label: "Active variants", value: overview && units(overview.variantCount), icon: Layers, tone: "text-violet-500 bg-violet-500/10" },
    { label: "Stock units", value: overview && units(overview.stockUnits), icon: Boxes, tone: "text-amber-500 bg-amber-500/10" },
    { label: "Inventory value (cost)", value: overview && "$" + money(overview.inventoryValue), icon: Coins, tone: "text-emerald-500 bg-emerald-500/10" },
  ];
  return (
    <section className="space-y-3" aria-label="Company inventory overview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Company overview</span>
        <span className="text-xs text-muted-foreground">All locations · stock includes archived items</span>
      </div>
      {failed && <p role="alert" className="text-sm text-destructive">Inventory summary unavailable. Use Refresh to retry.</p>}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="min-w-0 rounded-xl border bg-gradient-to-br from-card to-muted/30 p-3 sm:p-4">
            <span className={cn("mb-2 inline-flex rounded-lg p-2", tone)}>
              <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="break-words text-lg font-bold tabular-nums sm:text-2xl">{loading ? "…" : value ?? "—"}</p>
          </div>
        ))}
      </div>
      <div className="rounded-xl border bg-card p-3 sm:p-4">
        <div className="mb-3 flex items-center gap-2">
          <MapPin className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">Inventory by location</h2>
        </div>
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[{ id: 0, name: "All locations", code: "Company total" }, ...locations].map((location) => {
            const id = location.id === 0 ? "" : String(location.id);
            const stock = location.id === 0 ? overview : overview?.locations.find((entry) => entry.locationId === location.id);
            const isActive = locationId === id;
            return (
              <button
                key={location.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onLocation(id)}
                className={cn(
                  "min-w-0 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive ? "border-primary bg-primary/10" : "bg-background/50 hover:bg-muted"
                )}
              >
                <span className="block truncate text-sm font-semibold">{location.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{location.code}</span>
                <span className="mt-2 block text-sm font-semibold tabular-nums">
                  {overview ? units(stock?.stockUnits ?? 0) + " units" : "—"}
                </span>
                <span className="block break-words text-xs font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                  {overview ? "$" + money(stock?.inventoryValue ?? 0) : "—"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
