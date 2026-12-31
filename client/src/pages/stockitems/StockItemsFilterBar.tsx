// Search, group/grade/category filters, the layout switch and the toolbar column filters.
import { Grid2X2, List, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { stockItemHeaderFields } from "@shared/stockItemHeaderFilters";
import { StockItemsHeaderFilter } from "./StockItemsHeaderFilter";
import type { StockItemLookups, StockItemsFilterState } from "./stockItemsFeatureTypes";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

export type StockItemsViewMode = "list" | "grid";

function LookupSelect(props: {
  value: number | "none" | null;
  onChange: (value: string) => void;
  width: string;
  label: string;
  allLabel: string;
  noneLabel?: string;
  testId: string;
  options: readonly { id: number; name: string }[];
}) {
  return (
    <Select value={props.value === null ? "all" : String(props.value)} onValueChange={props.onChange}>
      <SelectTrigger
        className={`stock-items-select ${props.width}`}
        aria-label={props.label}
        data-testid={props.testId}
      >
        <SelectValue placeholder={props.allLabel} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{props.allLabel}</SelectItem>
        {props.noneLabel && <SelectItem value="none">{props.noneLabel}</SelectItem>}
        {props.options.map((option) => (
          <SelectItem key={option.id} value={String(option.id)}>
            {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function StockItemsSelectFilters({
  filters,
  lookups,
}: {
  filters: StockItemsFilterState;
  lookups: Pick<StockItemLookups, "stockGroups" | "stockGrades" | "stockCategories">;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { selectedGroupFilter, setSelectedGroupFilter, selectedGradeFilter, setSelectedGradeFilter } = filters;
  const { selectedCategoryFilter, setSelectedCategoryFilter } = filters;
  const { stockGroups, stockGrades, stockCategories } = lookups;
  return (
    <>
      <LookupSelect
        value={selectedGroupFilter}
        onChange={(value) => setSelectedGroupFilter(value === "all" ? null : parseInt(value))}
        width="w-40"
        label={t("stock-items.stockGroupLabel")}
        allLabel={t("stock-items.allGroups")}
        testId="select-stock-group"
        options={stockGroups}
      />
      {stockGrades.length > 0 && (
        <LookupSelect
          value={selectedGradeFilter}
          onChange={(value) => setSelectedGradeFilter(value === "all" ? null : parseInt(value))}
          width="w-36"
          label={t("stock-items.grade")}
          allLabel={t("stock-items.allGrades")}
          testId="select-grade-filter"
          options={stockGrades}
        />
      )}
      {stockCategories.length > 0 && (
        <LookupSelect
          value={selectedCategoryFilter}
          onChange={(value) =>
            setSelectedCategoryFilter(value === "all" ? null : value === "none" ? "none" : parseInt(value))
          }
          width="w-40"
          label={t("stock-items.category")}
          allLabel={t("stock-items.allCategories")}
          noneLabel={t("stock-items.noCategoryLabel")}
          testId="select-category-filter"
          options={stockCategories}
        />
      )}
    </>
  );
}

function StockItemsLayoutSwitch({
  viewMode,
  setViewMode,
}: {
  viewMode: StockItemsViewMode;
  setViewMode: (mode: StockItemsViewMode) => void;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <ToggleGroup aria-label={t("stock-items.stockItemsLayout")}>
      <ToggleGroupItem
        pressed={viewMode === "list"}
        aria-label={t("stock-items.listView")}
        onClick={() => setViewMode("list")}
        data-testid="button-stock-list-view"
      >
        <List className="h-4 w-4" />
      </ToggleGroupItem>
      <ToggleGroupItem
        pressed={viewMode === "grid"}
        aria-label={t("stock-items.gridView")}
        onClick={() => setViewMode("grid")}
        data-testid="button-stock-grid-view"
      >
        <Grid2X2 className="h-4 w-4" />
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

export function StockItemsFilterBar({
  companyId,
  filters,
  lookups,
  viewMode,
  setViewMode,
}: {
  companyId: number | undefined;
  filters: StockItemsFilterState;
  lookups: Pick<StockItemLookups, "stockGroups" | "stockGrades" | "stockCategories">;
  viewMode: StockItemsViewMode;
  setViewMode: (mode: StockItemsViewMode) => void;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { resetFilters, hasActiveFilters } = filters;
  const searchControl = (
    <SearchField
      placeholder={t("stock-items.searchNameCode")}
      value={filters.searchTerm}
      onValueChange={filters.setSearchTerm}
      wrapperClassName="stock-items-search min-w-0 flex-1 sm:min-w-48"
      className="stock-items-search-input"
      data-testid="input-search"
    />
  );
  const selectFilters = <StockItemsSelectFilters filters={filters} lookups={lookups} />;
  const activeSelectFilterCount =
    [filters.selectedGroupFilter, filters.selectedGradeFilter, filters.selectedCategoryFilter].filter(
      (value) => value !== null
    ).length + (filters.headerFilterQuery ? 1 : 0);

  return (
    <>
      <ErpMobileFilters
        label={t("stock-items.stockItemFilters")}
        quick={<div className="flex">{searchControl}</div>}
        activeCount={activeSelectFilterCount}
        onClear={resetFilters}
        canClear={hasActiveFilters}
        data-testid="stock-items-filters"
      >
        {(layout) =>
          layout === "sheet" ? (
            selectFilters
          ) : (
            <div className="stock-items-filter-bar flex flex-wrap gap-2">
              {searchControl}
              {selectFilters}
              {hasActiveFilters && (
                <Button variant="outline" type="button" onClick={resetFilters} data-testid="button-reset-filters">
                  <X className="me-2 h-4 w-4" />
                  {t("stock-items.resetFilters")}
                </Button>
              )}
              <StockItemsLayoutSwitch viewMode={viewMode} setViewMode={setViewMode} />
            </div>
          )
        }
      </ErpMobileFilters>

      <ColumnFiltersSection viewMode={viewMode} companyId={companyId} filters={filters} />
    </>
  );
}

function ColumnFiltersSection({
  viewMode,
  companyId,
  filters,
}: {
  viewMode: StockItemsViewMode;
  companyId: number | undefined;
  filters: StockItemsFilterState;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <PhoneFilterRow
      className={viewMode === "list" ? "flex flex-wrap gap-1 md:hidden phone-land:flex" : "flex flex-wrap gap-1"}
      role="group"
      aria-label={t("stock-items.columnFilters")}
    >
      {stockItemHeaderFields.map((field) => (
        <StockItemsHeaderFilter
          key={`${companyId}-${field}`}
          field={field}
          companyId={companyId}
          filters={filters}
          surface="toolbar"
        />
      ))}
    </PhoneFilterRow>
  );
}
