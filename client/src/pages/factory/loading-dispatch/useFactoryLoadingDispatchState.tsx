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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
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
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  // Rules apply inside the chosen status tab; tab counts keep the full trip list.
  const rules = useToolbarColumnRules(
    visibleTrips,
    dispatchTripColumns,
    `dispatch-trips:${orderId}:${filter}`,
    "dispatch-trips",
    t("factory-loading.truckTripColumnFilters")
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">{t("factory-loading.truckTrips")}</h2>
          <p className="text-xs text-muted-foreground">{t("factory-loading.eachTripHasIts")}</p>
        </div>
        <TabsList className="w-max" aria-label={t("factory-loading.dispatchStatusFilter")}>
          <PillTabButton selected={filter === "all"} onClick={() => setFilter("all")}>
            {tNode("factory-loading.all", { count: trips.length })}
          </PillTabButton>
          <PillTabButton selected={filter === "open"} onClick={() => setFilter("open")}>
            {tNode("factory-loading.open2", { openTrips })}
          </PillTabButton>
          <PillTabButton selected={filter === "closed"} onClick={() => setFilter("closed")}>
            {tNode("factory-loading.finished", { value: trips.length - openTrips })}
          </PillTabButton>
        </TabsList>
      </div>
      {tripsQuery.isPending && (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingDispatchRecords")}
        </div>
      )}
      {!tripsQuery.isPending && tripsQuery.isSuccess && visibleTrips.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-blue-200 bg-white/80 p-10 text-center dark:border-blue-500/25 dark:bg-[hsl(var(--factory-hue)_53%_13%)]">
          <Truck className="h-9 w-9 text-blue-500" />
          <p className="font-semibold">
            {trips.length === 0 ? t("factory-loading.noDispatchTripsYet") : t("factory-loading.noDispatchesMatchThis")}
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {trips.length === 0 ? t("factory-loading.createADispatchFor") : t("factory-loading.tryAnotherStatusFilter")}
          </p>
          {canCreate && trips.length === 0 && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="me-2 h-4 w-4" />
              {t("factory-loading.createFirstDispatch")}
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
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <MobileCardsTable className="w-full min-w-[620px] text-start text-sm" data-testid="dispatch-trips-table">
        <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              {t("factory-loading.trip")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t("factory-loading.created")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t("factory-loading.scannedBales")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t("factory-loading.status")}
            </th>
            <th scope="col" className="px-4 py-3 text-end font-medium">
              {t("factory-loading.action")}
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
