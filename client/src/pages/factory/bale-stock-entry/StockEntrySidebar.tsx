import { CalendarDays, Loader2, CheckCircle, MapPin, SlidersHorizontal, Boxes, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FactoryMobileActionBar } from "@/components/ui/factory-mobile";
import { Location } from "@shared/schema";
import type { CustomerOption, WorkerCategoryRow } from "./types";
import { CUSTOMER_LOGO_TRIGGER, LOCATION_TRIGGER, WORKER_GROUP_TRIGGER } from "./stockEntryA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

interface StockEntrySidebarProps {
  selectedLocationId: string;
  onLocationChange: (val: string) => void;
  activeLocations: Location[];
  entryDate: string;
  onEntryDateChange: (val: string) => void;
  workerCategoryFilter: string;
  onWorkerCategoryFilterChange: (val: string) => void;
  workerCategoryGroups: WorkerCategoryRow[];
  selectedCustomerId: string;
  onCustomerIdChange: (val: string) => void;
  allCustomers: CustomerOption[];
  totalQty: number;
  totalKg: number;
  isPending: boolean;
  onConfirm: () => void;
}

export function StockEntrySidebar({
  selectedLocationId,
  onLocationChange,
  activeLocations,
  entryDate,
  onEntryDateChange,
  workerCategoryFilter,
  onWorkerCategoryFilterChange,
  workerCategoryGroups,
  selectedCustomerId,
  onCustomerIdChange,
  allCustomers,
  totalQty,
  totalKg,
  isPending,
  onConfirm,
}: StockEntrySidebarProps) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <aside
      className="stock-entry-sidebar min-w-0 xl:sticky xl:top-6"
      aria-label={t("factory-production.stockEntryOptionsAnd")}
    >
      <div className="stock-entry-sidebar-panel min-w-0 space-y-5 rounded-2xl border bg-card p-3 shadow-xs sm:p-5">
        <div className="space-y-4">
          <div className="space-y-2">
            <h2 className="stock-entry-panel-title flex items-center gap-2 text-sm font-bold">
              <MapPin className="h-4 w-4 text-success-soft-foreground" aria-hidden="true" />
              {t("factory-production.locationDate")}
            </h2>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
              {renderStockEntrySidebarSelect(selectedLocationId, onLocationChange, activeLocations)}
              <div className="relative min-w-0">
                <CalendarDays className="pointer-events-none absolute start-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="date"
                  value={entryDate}
                  onChange={(e) => onEntryDateChange(e.target.value)}
                  className="h-11 min-w-0 rounded-xl ps-9"
                  aria-label={t("factory-production.stockEntryDate")}
                  data-testid="input-entry-date"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="stock-entry-panel-title flex items-center gap-2 text-sm font-bold">
              <SlidersHorizontal className="h-4 w-4 text-success-soft-foreground" aria-hidden="true" />
              {t("factory-production.filtersOptions")}
            </h2>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <div className="min-w-0 space-y-1">
                <Label className="px-1 text-xs font-semibold text-muted-foreground">
                  {t("factory-production.workerGroup")}
                </Label>
                <Select value={workerCategoryFilter} onValueChange={onWorkerCategoryFilterChange}>
                  <SelectTrigger className="min-h-11 w-full rounded-xl text-sm" {...WORKER_GROUP_TRIGGER}>
                    <SelectValue placeholder={t("factory-production.filterWorkers")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("factory-production.allWorkers2")}</SelectItem>
                    {workerCategoryGroups.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label className="px-1 text-xs font-semibold text-muted-foreground">
                  {t("factory-production.customerPrintLogo")}
                </Label>
                <Select value={selectedCustomerId} onValueChange={onCustomerIdChange}>
                  <SelectTrigger className="min-h-11 w-full rounded-xl text-sm" {...CUSTOMER_LOGO_TRIGGER}>
                    <SelectValue placeholder={t("factory-production.globalCustomerLogo")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("factory-production.noGlobalLogo")}</SelectItem>
                    {allCustomers
                      .filter((c) => c.active)
                      .map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.legalName}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>

        <div className="stock-entry-total-grid grid grid-cols-2 gap-3 border-t pt-4">
          <TotalBales2Section totalQty={totalQty} />
          <div className="stock-entry-total-tile min-w-0 rounded-xl bg-muted/40 p-3">
            <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <Scale className="h-4 w-4 text-success-soft-foreground" aria-hidden="true" />
              {t("factory-production.totalWeight3")}
            </span>
            <span
              className="mt-1 block wrap-break-word text-xl font-black tabular-nums text-primary"
              data-testid="text-total-kg"
            >
              {totalKg.toFixed(1)}
              <span className="ms-1 text-xs font-bold text-muted-foreground">KG</span>
            </span>
          </div>
        </div>

        <FactoryMobileActionBar className="min-[360px]:grid-cols-1">
          <Button
            className="stock-entry-confirm min-h-12 w-full gap-2 rounded-xl text-sm font-bold sm:min-h-12"
            disabled={totalQty === 0 || !selectedLocationId || isPending}
            onClick={onConfirm}
            data-testid="button-confirm-stock-entry"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-production.processing2")}
              </>
            ) : (
              <>
                <CheckCircle className="h-4 w-4" />{" "}
                {tNode("factory-production.confirmPrintLabels", { value: totalQty > 0 && ` (${totalQty})` })}
              </>
            )}
          </Button>
        </FactoryMobileActionBar>
      </div>
    </aside>
  );
}

function TotalBales2Section({ totalQty }: { totalQty: StockEntrySidebarProps["totalQty"] }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="stock-entry-total-tile min-w-0 rounded-xl bg-muted/40 p-3">
      <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <Boxes className="h-4 w-4 text-success-soft-foreground" aria-hidden="true" />
        {t("factory-production.totalBales2")}
      </span>
      <span
        className="mt-1 block wrap-break-word text-xl font-black tabular-nums text-primary"
        data-testid="text-total-qty"
      >
        {totalQty}
      </span>
    </div>
  );
}

function renderStockEntrySidebarSelect(
  selectedLocationId: string,
  onLocationChange: (val: string) => void,
  activeLocations: StockEntrySidebarProps["activeLocations"]
) {
  return (
    <Select value={selectedLocationId} onValueChange={onLocationChange} disabled={activeLocations.length <= 1}>
      <SelectTrigger className="min-h-11 w-full rounded-xl" {...LOCATION_TRIGGER}>
        <SelectValue placeholder={factoryProductionText("factory-production.selectWarehouse")} />
      </SelectTrigger>
      <SelectContent>
        {activeLocations?.map((loc) => (
          <SelectItem key={loc.id} value={loc.id.toString()}>
            {loc.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
