import { renderStockGroup } from "./renderStockGroup";
import { sumFinancialInventoryRows } from "@shared/financialErpStockValue";
import { useCompany } from "@/contexts/CompanyContext";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";
import { Package, Warehouse, ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchField } from "@/components/ui/search-field";
import type { CombinedStockViewProps } from "./CombinedStockViewTypes";
import { useCombinedInventoryHeaderFilters } from "./useCombinedInventoryHeaderFilters";
import { useCombinedStockViewState } from "./useCombinedStockViewState";
import { CombinedStockViewContent } from "./CombinedStockViewContent";
import { CombinedStockExcelExport } from "./CombinedStockExcelExport";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog, LocationInventoryMessage } from "@/i18n/catalog/location-inventory";

export function CombinedStockView(props: CombinedStockViewProps) {
  const { selectedCompany } = useCompany();
  return <CombinedStockViewScoped key={JSON.stringify([selectedCompany?.id, selectedCompany?.role])} {...props} />;
}

function CombinedStockViewScoped({
  showZeroStock,
  setShowZeroStock,
  allInventoryLoading,
  filteredCombinedRows: baseRows,
  allInventoryData,
  allInventoryLocations,
  allInventoryGroups,
  allLocations,
  categoriesList,
  allStockSearchTerm,
  setAllStockSearchTerm,
  allStockGroupFilter,
  setAllStockGroupFilter,
  allStockLocationFilter,
  setAllStockLocationFilter,
  allStockCategoryFilter,
  setAllStockCategoryFilter,
  allStockSelectedRowIndex,
  openMovement,
  formatAmount,
  posUser,
  allStockTableRef,
}: CombinedStockViewProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { mobileCards, uniqueLocationNames, dropdownLocations, uniqueCategories, visibleLocations } =
    useCombinedStockViewState({ allInventoryLocations, allLocations, categoriesList, allStockLocationFilter });

  const costFields = useErpCostFields();
  const canFilterCost = !posUser && costFields !== undefined && !areErpExportCostsHidden(costFields, "stock_rates");
  const { fields, filteredCombinedRows, filtersActive, menu, sortActive, reset } = useCombinedInventoryHeaderFilters(
    baseRows,
    visibleLocations,
    uniqueCategories.length > 0,
    canFilterCost,
    JSON.stringify([allStockGroupFilter, allStockLocationFilter, allStockCategoryFilter])
  );

  const renderCombinedStockViewContent = () =>
    allInventoryLoading ? (
      <div className="p-4 space-y-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    ) : filteredCombinedRows.length === 0 ? (
      <EmptyState
        icon={Package}
        title={
          allInventoryData.length === 0 ? t("location-inventory.noStockFound") : t("location-inventory.noMatchingItems")
        }
        description={
          allInventoryData.length === 0
            ? t("location-inventory.stockHasNotBeen")
            : t("location-inventory.tryAdjustingYourSearch")
        }
      />
    ) : (
      <div className="w-full overflow-x-auto" ref={allStockTableRef as React.RefObject<HTMLDivElement>}>
        <CombinedStockViewContent
          allStockGroupFilter={allStockGroupFilter}
          allStockSelectedRowIndex={filtersActive ? -1 : allStockSelectedRowIndex}
          filteredCombinedRows={filteredCombinedRows}
          formatAmount={formatAmount}
          mobileCards={mobileCards}
          renderColumnHeader={(field) => menu(field, "table")}
          sortActive={sortActive}
          openMovement={openMovement}
          uniqueCategories={uniqueCategories}
          visibleLocations={visibleLocations}
        />
      </div>
    );
  return (
    <div className="space-y-4">
      {!allInventoryLoading && filteredCombinedRows.length > 0 && (
        <CombinedStockStatsBar
          rows={filteredCombinedRows}
          locationCount={uniqueLocationNames.length}
          posUser={posUser}
          formatAmount={formatAmount}
          filtersActive={filtersActive}
        />
      )}

      <Card className="w-full">
        {/* Keep header filters accessible from mobile cards and when the current result is empty. */}
        {!allInventoryLoading && (
          <div
            className={`flex flex-wrap items-center gap-2 border-b px-4 py-2 ${filteredCombinedRows.length ? "md:hidden phone-land:flex" : ""}`}
            aria-label={t("location-inventory.inventoryColumnFilters")}
          >
            {fields.map((field) => (
              <span key={field}>{menu(field, "mobile")}</span>
            ))}
          </div>
        )}
        {/* Filters row */}
        <div className="flex flex-col sm:flex-row flex-wrap gap-3 p-4 border-b">
          <SearchField
            placeholder={t("location-inventory.searchItemsByName2")}
            value={allStockSearchTerm}
            onValueChange={setAllStockSearchTerm}
            wrapperClassName="flex-1 min-w-48"
            data-testid="input-all-stock-search"
          />
          {renderStockGroup(allStockGroupFilter, setAllStockGroupFilter, allInventoryGroups)}
          <Select
            value={allStockLocationFilter || "__all__"}
            onValueChange={(v) => setAllStockLocationFilter(v === "__all__" ? "" : v)}
          >
            <SelectTrigger
              className="w-full sm:w-48"
              aria-label={t("location-inventory.location")}
              data-testid="select-all-stock-location"
            >
              <SelectValue placeholder={t("location-inventory.allLocations")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("location-inventory.allLocations")}</SelectItem>
              {dropdownLocations.map((loc) => (
                <SelectItem key={loc.id ?? loc.name} value={loc.name}>
                  {loc.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {uniqueCategories.length > 0 && (
            <Popover>
              {renderSelectAllStockCategory(allStockCategoryFilter, uniqueCategories)}
              <PopoverContent className="w-56 p-2" align="start">
                <div className="space-y-1 max-h-64 overflow-y-auto">
                  {uniqueCategories.map((cat) => {
                    const val = String(cat.id);
                    const checked = allStockCategoryFilter.includes(val);
                    return (
                      <div
                        key={cat.id}
                        className="flex items-center gap-2 px-2 py-1.5 rounded-md hover-elevate cursor-pointer"
                        {...activationProps(
                          () =>
                            setAllStockCategoryFilter((prev) =>
                              checked ? prev.filter((v) => v !== val) : [...prev, val]
                            ),
                          { role: null }
                        )}
                      >
                        <Checkbox checked={checked} />
                        <span className="text-sm">{cat.name}</span>
                      </div>
                    );
                  })}
                </div>
                {allStockCategoryFilter.length > 0 && (
                  <div className="border-t mt-2 pt-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full text-xs"
                      onClick={() => setAllStockCategoryFilter([])}
                    >
                      {t("location-inventory.clear")}
                    </Button>
                  </div>
                )}
              </PopoverContent>
            </Popover>
          )}
          {filtersActive && (
            <Button type="button" variant="outline" onClick={reset}>
              {t("location-inventory.clearColumnFilters")}
            </Button>
          )}
          <ZeroStockToggle showZeroStock={showZeroStock} setShowZeroStock={setShowZeroStock} />
          <CombinedStockExcelExport
            rows={filteredCombinedRows}
            visibleLocations={visibleLocations}
            uniqueCategories={uniqueCategories}
            groups={allInventoryGroups}
            search={allStockSearchTerm}
            groupFilter={allStockGroupFilter}
            locationFilter={allStockLocationFilter}
            categoryFilter={allStockCategoryFilter}
            headerFilterActive={filtersActive}
            hideCost={!!posUser}
            disabled={allInventoryLoading}
          />
        </div>
        {renderCombinedStockViewContent()}
      </Card>
    </div>
  );
}

function ZeroStockToggle({
  showZeroStock,
  setShowZeroStock,
}: {
  showZeroStock: boolean;
  setShowZeroStock: (show: boolean) => void;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <Button
      type="button"
      variant={showZeroStock ? "default" : "outline"}
      aria-pressed={showZeroStock}
      onClick={() => setShowZeroStock(!showZeroStock)}
      data-testid="button-combined-zero-stock"
    >
      {showZeroStock ? t("location-inventory.hide0Stock") : t("location-inventory.show0Stock")}
    </Button>
  );
}

function renderSelectAllStockCategory(
  allStockCategoryFilter: string[],
  uniqueCategories: ReturnType<typeof useCombinedStockViewState>["uniqueCategories"]
) {
  return (
    <PopoverTrigger asChild>
      <Button
        variant="outline"
        className="w-full sm:w-48 justify-between font-normal"
        data-testid="select-all-stock-category"
      >
        <span className="truncate">
          {allStockCategoryFilter.length === 0 ? (
            <LocationInventoryMessage k="location-inventory.allCategories" />
          ) : allStockCategoryFilter.length === 1 ? (
            allStockCategoryFilter[0] === "none" ? (
              <LocationInventoryMessage k="location-inventory.noCategory" />
            ) : (
              (uniqueCategories.find((c) => String(c.id) === allStockCategoryFilter[0])?.name ??
              allStockCategoryFilter[0])
            )
          ) : (
            <LocationInventoryMessage
              k="location-inventory.categories"
              params={{ count: String(allStockCategoryFilter.length) }}
            />
          )}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </Button>
    </PopoverTrigger>
  );
}

function CombinedStockStatsBar({
  rows,
  locationCount,
  posUser,
  formatAmount,
  filtersActive,
}: {
  rows: readonly { totalValue: number }[];
  locationCount: number;
  posUser: CombinedStockViewProps["posUser"];
  formatAmount: CombinedStockViewProps["formatAmount"];
  filtersActive: boolean;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="flex flex-wrap gap-3 mb-4">
      <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
        <Package className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold">{rows.length.toLocaleString()}</span>
        <span className="text-xs text-muted-foreground">{t("location-inventory.items")}</span>
      </div>
      <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
        <Warehouse className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold">{locationCount.toLocaleString()}</span>
        <span className="text-xs text-muted-foreground">{t("location-inventory.locations")}</span>
      </div>
      {!posUser && (
        <div className="flex items-center gap-2 bg-primary/10 rounded-lg px-3 py-2">
          <span className="text-sm font-semibold font-mono text-primary">
            {formatAmount(sumFinancialInventoryRows(rows))}
          </span>
          <span className="text-xs text-muted-foreground">
            {filtersActive ? t("location-inventory.filteredValue") : t("location-inventory.totalValue")}
          </span>
        </div>
      )}
    </div>
  );
}
