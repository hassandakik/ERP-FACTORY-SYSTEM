import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./useFactoryDispatchOrderDashboardState.tsx
import { Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtAmount, type Overview } from "./FactoryDispatchOrderDashboardTypes";
import type { useFactoryDispatchOrderDashboardState } from "./useFactoryDispatchOrderDashboardState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { formatUsd } from "@/lib/moneyDisplay";

type Trip = Overview["trips"][number];
const tripColumns = defineLoadedTableColumns(
  ["trip", "status", "financial", "bales", "weight", "po"] as const,
  labelSet(
    {
      trip: "factory-loading.trip",
      status: "factory-loading.status",
      financial: "factory-loading.financialStatus",
      bales: "factory-loading.scannedBales",
      weight: "factory-loading.scannedKg",
      po: "factory-loading.poExcel",
    },
    factoryLoadingText
  ),
  { trip: "number", status: "text", financial: "text", bales: "number", weight: "number", po: "text" },
  {
    trip: (r: Trip) => String(r.dispatchNumber),
    status: (r: Trip) => r.status,
    financial: (r: Trip) => r.financialStatus,
    bales: (r: Trip) => String(r.scannedBales),
    weight: (r: Trip) => r.scannedWeightKg,
    po: (r: Trip) =>
      r.exportedAt
        ? factoryLoadingText("factory-loading.generated")
        : factoryLoadingText("factory-loading.notGenerated"),
  }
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
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryLoadingCatalog);
  const rules = useToolbarColumnRules(
    canFilter ? filteredTrips : [],
    tripColumns,
    JSON.stringify([filterScope, search, canFilter]),
    "dispatch-overview-trips",
    mt("factory-loading.tripColumnFilters")
  );
  const shown = canFilter ? rules.filteredRows : filteredTrips;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{mt("factory-loading.oneRowPerPhysical")}</p>
        <Input
          className="h-9 w-full sm:w-60"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={mt("factory-loading.searchTripPoOr")}
          aria-label={mt("factory-loading.searchFinancialTripReports")}
        />
      </div>
      {rules.controls}
      {!shown.length && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {mt("factory-loading.noMatchingTrips")}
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
                <Truck className="h-4 w-4 text-brand-soft-foreground" />
                <span className="font-semibold text-sm">
                  {mtNode("factory-loading.trip2", { dispatchNumber: String(t.dispatchNumber).padStart(3, "0") })}
                </span>
                <Badge variant="outline">{label(t.status)}</Badge>
                <Badge variant="secondary">{label(t.financialStatus)}</Badge>
              </div>
              <Button size="sm" variant="outline" onClick={() => onOpenTrip(Number(t.id))}>
                {mt("factory-loading.openTrip")}
              </Button>
            </div>
            <ScannedSection t={t} />
            <div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
              <span>
                {mtNode("factory-loading.closedPostId", {
                  date: date(t.closedAt),
                  postingId: t.postingId ?? mt("factory-loading.notPosted"),
                })}
              </span>
              <span>
                {mtNode("factory-loading.poExcel2", {
                  value: t.exportedAt
                    ? mt("factory-loading.generatedImportNotConfirmed")
                    : mt("factory-loading.notGenerated"),
                })}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ScannedSection({ t }: { t: Trip }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs md:grid-cols-4">
      <div>
        <span className="text-muted-foreground">{mt("factory-loading.scanned")}</span>
        <p className="font-mono font-medium">
          {mtNode("factory-loading.balesKg", {
            scannedBales: t.scannedBales,
            fmtAmount: fmtAmount(t.scannedWeightKg),
          })}
        </p>
      </div>
      <div>
        <span className="text-muted-foreground">{mt("factory-loading.postedGoods")}</span>
        <p className="font-mono font-medium">{formatUsd(t.goodsSubtotal)}</p>
      </div>
      <div>
        <span className="text-muted-foreground">{mt("factory-loading.customerChargesDiscounts")}</span>
        <p className="font-mono font-medium">
          + {fmtAmount(t.billableCharges)} / − {fmtAmount(t.discounts)}
        </p>
      </div>
      <div>
        <span className="text-muted-foreground">{mt("factory-loading.previouslyPostedReceivable")}</span>
        <p className="font-mono font-semibold">{formatUsd(t.customerTotal)}</p>
      </div>
    </div>
  );
}
