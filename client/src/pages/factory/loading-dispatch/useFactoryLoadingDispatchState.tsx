// Extracted from ./FactoryLoadingDispatch.tsx to keep that module under the source-size cap.
import { Loader2, Plus, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PillTabButton, TabsList } from "@/components/ui/tabs";
import {
  FactoryLoadingDispatchTripRows,
  useFactoryLoadingDispatchState,
} from "./FactoryLoadingDispatchStateAndTripRows";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import type { ComponentProps } from "react";
import type { DispatchTrip } from "./FactoryLoadingDispatchTripEditor";
import { dispatchTripColumns } from "./dispatchTripColumns";
export { useFactoryLoadingDispatchState } from "./FactoryLoadingDispatchStateAndTripRows";

export function FactoryLoadingDispatchSection({
  canCreate,
  filter,
  formatDisplayDateTime,
  navigate,
  openTrips,
  orderId,
  setCreateOpen,
  setFilter,
  trips,
  tripsQuery,
  visibleTrips,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchState>,
  | "canCreate"
  | "filter"
  | "formatDisplayDateTime"
  | "navigate"
  | "openTrips"
  | "orderId"
  | "setCreateOpen"
  | "setFilter"
  | "trips"
  | "tripsQuery"
  | "visibleTrips"
>) {
  // Rules apply inside the chosen status tab; tab counts keep the full trip list.
  const rules = useToolbarColumnRules(
    visibleTrips,
    dispatchTripColumns,
    `dispatch-trips:${orderId}:${filter}`,
    "dispatch-trips",
    "Truck trip column filters"
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">Truck trips</h2>
          <p className="text-xs text-muted-foreground">Each trip has its own record, operator and status.</p>
        </div>
        <TabsList className="w-max" aria-label="Dispatch status filter">
          <PillTabButton selected={filter === "all"} onClick={() => setFilter("all")}>
            All ({trips.length})
          </PillTabButton>
          <PillTabButton selected={filter === "open"} onClick={() => setFilter("open")}>
            Open ({openTrips})
          </PillTabButton>
          <PillTabButton selected={filter === "closed"} onClick={() => setFilter("closed")}>
            Finished ({trips.length - openTrips})
          </PillTabButton>
        </TabsList>
      </div>
      {tripsQuery.isPending && (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading dispatch records…
        </div>
      )}
      {!tripsQuery.isPending && tripsQuery.isSuccess && visibleTrips.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-blue-200 bg-white/80 p-10 text-center dark:border-blue-500/25 dark:bg-[hsl(var(--factory-hue)_53%_13%)]">
          <Truck className="h-9 w-9 text-blue-500" />
          <p className="font-semibold">
            {trips.length === 0 ? "No dispatch trips yet" : "No dispatches match this filter"}
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {trips.length === 0
              ? "Create a dispatch for the first truck. Every additional trip will be tracked separately."
              : "Try another status filter to see the other trips."}
          </p>
          {canCreate && trips.length === 0 && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="me-2 h-4 w-4" />
              Create first dispatch
            </Button>
          )}
        </div>
      )}
      {rules.controls}
      {visibleTrips.length > 0 && (
        <TripsTable
          rows={rules.filteredRows}
          noMatches={rules.noMatches}
          formatDisplayDateTime={formatDisplayDateTime}
          navigate={navigate}
          orderId={orderId}
        />
      )}
    </div>
  );
}

/** The trip table; rows are the column-filtered trips of the chosen status tab. */
function TripsTable({
  rows,
  noMatches,
  formatDisplayDateTime,
  navigate,
  orderId,
}: {
  rows: DispatchTrip[];
  noMatches: boolean;
  formatDisplayDateTime: (date: Date | string) => string;
  navigate: ComponentProps<typeof FactoryLoadingDispatchTripRows>["navigate"];
  orderId: number;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <MobileCardsTable className="w-full min-w-[620px] text-start text-sm" data-testid="dispatch-trips-table">
        <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              Trip
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Created
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Scanned bales
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Status
            </th>
            <th scope="col" className="px-4 py-3 text-end font-medium">
              Action
            </th>
          </tr>
        </thead>
        <FactoryLoadingDispatchTripRows
          visibleTrips={rows}
          formatDisplayDateTime={formatDisplayDateTime}
          navigate={navigate}
          orderId={orderId}
        />
        {noMatches && (
          <tbody>
            <NoMatches colSpan={5} />
          </tbody>
        )}
      </MobileCardsTable>
    </div>
  );
}
