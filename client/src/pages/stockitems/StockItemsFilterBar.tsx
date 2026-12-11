// Search, group/grade/category filters, the layout switch and the toolbar column filters.
import { Grid2X2, List, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { stockItemHeaderFields } from "@shared/stockItemHeaderFilters";
import { StockItemsHeaderFilter } from "./StockItemsHeaderFilter";
import type { StockItemLookups, StockItemsFilterState } from "./stockItemsFeatureTypes";

export type StockItemsViewMode = "list" | "grid";

function StockItemsSelectFilters({
  filters,
  lookups,
}: {
  filters: StockItemsFilterState;
  lookups: Pick<StockItemLookups, "stockGroups" | "stockGrades" | "stockCategories">;
}) {
  const { selectedGroupFilter, setSelectedGroupFilter, selectedGradeFilter, setSelectedGradeFilter } = filters;
  const { selectedCategoryFilter, setSelectedCategoryFilter } = filters;
  const { stockGroups, stockGrades, stockCategories } = lookups;
  return (
    <>
      <Select
        value={selectedGroupFilter === null ? "all" : String(selectedGroupFilter)}
        onValueChange={(value) => setSelectedGroupFilter(value === "all" ? null : parseInt(value))}
      >
        <SelectTrigger className="stock-items-select w-40" aria-label="Stock group" data-testid="select-stock-group">
          <SelectValue placeholder="All Groups" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Groups</SelectItem>
          {stockGroups.map((group) => (
            <SelectItem key={group.id} value={String(group.id)}>
              {group.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {stockGrades.length > 0 && (
        <Select
          value={selectedGradeFilter === null ? "all" : String(selectedGradeFilter)}
          onValueChange={(value) => setSelectedGradeFilter(value === "all" ? null : parseInt(value))}
        >
          <SelectTrigger className="stock-items-select w-36" aria-label="Grade" data-testid="select-grade-filter">
            <SelectValue placeholder="All Grades" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Grades</SelectItem>
            {stockGrades.map((grade) => (
              <SelectItem key={grade.id} value={String(grade.id)}>
                {grade.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {stockCategories.length > 0 && (
        <Select
          value={selectedCategoryFilter === null ? "all" : String(selectedCategoryFilter)}
          onValueChange={(value) =>
            setSelectedCategoryFilter(value === "all" ? null : value === "none" ? "none" : parseInt(value))
          }
        >
          <SelectTrigger className="stock-items-select w-40" aria-label="Category" data-testid="select-category-filter">
            <SelectValue placeholder="All Categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            <SelectItem value="none">No Category</SelectItem>
            {stockCategories.map((category) => (
              <SelectItem key={category.id} value={String(category.id)}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
  return (
    <div className="stock-items-layout-switch" role="group" aria-label="Stock items layout">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="List view"
        aria-pressed={viewMode === "list"}
        onClick={() => setViewMode("list")}
        data-testid="button-stock-list-view"
        className={viewMode === "list" ? "stock-items-layout-active" : ""}
      >
        <List className="h-4 w-4" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Grid view"
        aria-pressed={viewMode === "grid"}
        onClick={() => setViewMode("grid")}
        data-testid="button-stock-grid-view"
        className={viewMode === "grid" ? "stock-items-layout-active" : ""}
      >
        <Grid2X2 className="h-4 w-4" />
      </Button>
    </div>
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
  const { resetFilters, hasActiveFilters } = filters;
  const searchControl = (
    <SearchField
      placeholder="Search by name or code..."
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
        label="Stock item filters"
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
                  Reset filters
                </Button>
              )}
              <StockItemsLayoutSwitch viewMode={viewMode} setViewMode={setViewMode} />
            </div>
          )
        }
      </ErpMobileFilters>

      <div
        className={viewMode === "list" ? "flex flex-wrap gap-1 md:hidden phone-land:flex" : "flex flex-wrap gap-1"}
        role="group"
        aria-label="Column filters"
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
      </div>
    </>
  );
}
