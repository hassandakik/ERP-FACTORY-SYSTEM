import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./useFactoryDispatchOrderDashboardState.tsx
import { Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtAmount, type Overview } from "./FactoryDispatchOrderDashboardTypes";
import type { useFactoryDispatchOrderDashboardState } from "./useFactoryDispatchOrderDashboardState";

type Trip = Overview["trips"][number];
const tripColumns = defineLoadedTableColumns(
  ["trip", "status", "financial", "bales", "weight", "po"] as const,
  { trip: "Trip", status: "Status", financial: "Financial status", bales: "Scanned bales", weight: "Scanned KG", po: "PO Excel" },
  { trip: "number", status: "text", financial: "text", bales: "number", weight: "number", po: "text" },
  { trip: (r: Trip) => String(r.dispatchNumber), status: (r: Trip) => r.status, financial: (r: Trip) => r.financialStatus, bales: (r: Trip) => String(r.scannedBales), weight: (r: Trip) => r.scannedWeightKg, po: (r: Trip) => r.exportedAt ? "Generated" : "Not generated" }
);
export function DispatchDashboardTripRows({
  date,
  filteredTrips,
  filterScope,
  canFilter,
  label,
  onOpenTrip,
  search,
  setSearch,
}: Pick<
  ReturnType<typeof useFactoryDispatchOrderDashboardState>,
  "date" | "filteredTrips" | "label" | "onOpenTrip" | "search" | "setSearch"
> & { filterScope: string; canFilter: boolean }) {
  const rules = useToolbarColumnRules(canFilter ? filteredTrips : [], tripColumns, JSON.stringify([filterScope, search, canFilter]), "dispatch-overview-trips", "Trip column filters");
  const shown = canFilter ? rules.filteredRows : filteredTrips;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          One row per physical trip, with separate live POST accounting evidence.
        </p>
        <Input
          className="h-9 w-full sm:w-60"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search trip, PO or status…"
          aria-label="Search financial trip reports"
        />
      </div>
      {rules.controls}
      {!shown.length && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No matching trips.
        </p>
      )}
      <div className="space-y-2">
        {shown.map((t) => (
          <div
            key={t.id}
            className="rounded-xl border border-border bg-card p-3"
            data-testid={"dispatch-overview-trip-" + t.id}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-blue-600" />
                <span className="font-semibold text-sm">Trip #{String(t.dispatchNumber).padStart(3, "0")}</span>
                <Badge variant="outline">{label(t.status)}</Badge>
                <Badge variant="secondary">{label(t.financialStatus)}</Badge>
              </div>
              <Button size="sm" variant="outline" onClick={() => onOpenTrip(Number(t.id))}>
                Open trip
              </Button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs md:grid-cols-4">
              <div>
                <span className="text-muted-foreground">Scanned</span>
                <p className="font-mono font-medium">
                  {t.scannedBales} bales · {fmtAmount(t.scannedWeightKg)} kg
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Posted goods</span>
                <p className="font-mono font-medium">$ {fmtAmount(t.goodsSubtotal)}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Customer charges / discounts</span>
                <p className="font-mono font-medium">
                  + {fmtAmount(t.billableCharges)} / − {fmtAmount(t.discounts)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Previously posted receivable</span>
                <p className="font-mono font-semibold">$ {fmtAmount(t.customerTotal)}</p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
              <span>
                Closed: {date(t.closedAt)} · POST ID: {t.postingId ?? "Not posted"}
              </span>
              <span>PO Excel: {t.exportedAt ? "Generated — import not confirmed" : "Not generated"}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
