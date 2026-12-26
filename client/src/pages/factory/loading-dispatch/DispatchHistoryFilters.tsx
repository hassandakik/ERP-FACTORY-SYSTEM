import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { type Source } from "./FactoryDispatchOrderDashboardTypes";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";
import { type useFactoryDispatchOrderDashboardState } from "./useFactoryDispatchOrderDashboardState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export type DashboardState = ReturnType<typeof useFactoryDispatchOrderDashboardState>;

export function DispatchHistoryFilters({
  source,
  setSource,
  setExpanded,
  filterTrip,
  setFilterTrip,
  value,
  history,
}: Pick<DashboardState, "filterTrip" | "history" | "setExpanded" | "setFilterTrip" | "setSource" | "source"> &
  Pick<{ value: NonNullable<DashboardState["value"]>; filterScope: string; canFilter: boolean }, "value">) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-wrap gap-2">
      <Select
        value={source}
        onValueChange={(v) => {
          setSource(v as Source);
          setExpanded(null);
        }}
      >
        <SelectTrigger aria-label={mt("factory-loading.activityHistorySource")} className="h-9 w-auto text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">{mt("factory-loading.allActivity")}</SelectItem>
          <SelectItem value="PHYSICAL">{mt("factory-loading.physicalScansDispatch")}</SelectItem>
          <SelectItem value="FINANCIAL">{mt("factory-loading.financialInvoice")}</SelectItem>
          <SelectItem value="CLOSURE">{mt("factory-loading.signedTruckClosures")}</SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={filterTrip}
        onValueChange={(v) => {
          setFilterTrip(v);
          setExpanded(null);
        }}
      >
        <SelectTrigger aria-label={mt("factory-loading.activityHistoryDispatch")} className="h-9 w-auto text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">{mt("factory-loading.allTrucks")}</SelectItem>
          {value.trips.map((t) => (
            <SelectItem key={t.id} value={String(t.id)}>
              {mtNode("factory-loading.trip2", { dispatchNumber: t.dispatchNumber })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" onClick={() => void history.refetch()} disabled={history.isFetching}>
        <RefreshCw className={"me-1.5 h-4 w-4 " + (history.isFetching ? "animate-spin" : "")} />{" "}
        {mt("factory-loading.refreshHistory")}
      </Button>
    </div>
  );
}
