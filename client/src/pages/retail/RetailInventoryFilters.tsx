import { useState } from "react";
import { ChevronDown, Grid2X2, List, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { DEFAULT_RETAIL_STOCK_STATUS, type RetailCatalogSort } from "./retailInventoryTypes";
import type { useRetailInventoryState } from "./useRetailInventoryState";
import { EMPTY_RECEIPT_FILTERS, RetailReceiptFilterFields } from "./RetailReceiptFilterFields";
import {
  buildInventoryFilters,
  resetInventoryFilters,
  sortOptions,
  type FilterOption as Option,
  type InventoryFilter,
} from "./retailInventoryFilterOptions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailText, retailCatalog } from "@/i18n/catalog/retail";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type State = ReturnType<typeof useRetailInventoryState>;
type CatalogView = "grid" | "table";

const DESKTOP_FILTERS = 4;

function FilterSelect({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground", className)}>
      {label}
      <span className="relative min-w-0">
        <select
          className="h-10 w-full min-w-0 appearance-none truncate rounded-lg border border-input bg-background ps-3 pe-9 text-sm text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:h-11"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={label}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-60"
          aria-hidden="true"
        />
      </span>
    </label>
  );
}

function CatalogViewToggle({ view, onView }: { view: CatalogView; onView: (view: CatalogView) => void }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <ToggleGroup className="ms-auto" aria-label={t("retail.retailInventoryFilters.catalogView")}>
      <ToggleGroupItem pressed={view === "grid"} onClick={() => onView("grid")}>
        <Grid2X2 className="h-4 w-4" /> {t("retail.retailInventoryFilters.grid")}
      </ToggleGroupItem>
      <ToggleGroupItem pressed={view === "table"} onClick={() => onView("table")}>
        <List className="h-4 w-4" /> {t("retail.retailInventoryFilters.table")}
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

function ActiveFilterChips({
  state,
  active,
  apply,
  reset,
}: {
  state: State;
  active: InventoryFilter[];
  apply: (change: () => void) => void;
  reset: () => void;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);
  const includesZeroStock = state.stockStatus === "all" || state.stockStatus === "out";
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-3">
      <Button
        size="sm"
        variant={includesZeroStock ? "secondary" : "outline"}
        onClick={() => apply(() => state.setStockStatus(includesZeroStock ? DEFAULT_RETAIL_STOCK_STATUS : "all"))}
      >
        {includesZeroStock ? t("retail.hideZeroStockItems") : t("retail.showZeroStockItems")}
      </Button>
      {state.search.trim() && (
        <Button
          variant="outline"
          size="sm"
          className="max-w-full gap-1"
          onClick={() => apply(() => state.setSearch(""))}
        >
          <span className="truncate">{tNode("retail.retailInventoryFilters.search", { search: state.search })}</span>
          <X className="h-3 w-3 shrink-0" />
        </Button>
      )}
      {active.map((filter) => (
        <Button
          key={filter.label}
          variant="outline"
          size="sm"
          className="max-w-full gap-1"
          onClick={() => apply(() => filter.change(filter.defaultValue))}
        >
          <span className="truncate">
            {filter.options.find((option) => option.value === filter.value)?.label ?? filter.value}
          </span>
          <X className="h-3 w-3 shrink-0" />
        </Button>
      ))}
      {state.showArchived && (
        <Button size="sm" variant="outline" className="gap-1" onClick={() => apply(() => state.setShowArchived(false))}>
          {t("retail.retailInventoryFilters.archivedIncluded")}
          <X className="h-3 w-3" />
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={reset} className="gap-1 text-primary">
        <RotateCcw className="h-3.5 w-3.5" /> {t("retail.retailInventoryFilters.clearAll")}
      </Button>
      <span className="ms-auto text-xs text-muted-foreground" aria-live="polite">
        {state.catalogPending
          ? t("retail.updating")
          : state.catalogFailed
            ? t("retail.unavailable")
            : retailText("retail.numberProductsFound", { number: state.catalogPage?.total ?? 0 })}
      </span>
    </div>
  );
}

function FilterFields({
  state,
  filters,
  receiptFilters,
  open,
  apply,
}: {
  state: State;
  filters: InventoryFilter[];
  receiptFilters: NonNullable<State["receiptFilters"]>;
  open: boolean;
  apply: (change: () => void) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  // The everyday filters come first; a desktop shows those and keeps the others behind "Filters".
  const everyday = [filters[0], filters[1], filters[2], filters[5]];
  const ordered = [...everyday, ...filters.filter((filter) => !everyday.includes(filter))];
  return (
    <div className={cn("space-y-3", open ? "block" : "hidden", "lg:block")} data-testid="retail-inventory-filter-panel">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {ordered.map((filter, index) => (
          <FilterSelect
            key={filter.label}
            className={cn(index >= DESKTOP_FILTERS && (open ? "lg:order-1" : "lg:hidden"))}
            label={filter.label}
            value={filter.value}
            options={filter.options}
            onChange={(value) => apply(() => filter.change(value))}
          />
        ))}
        <FilterSelect
          label={t("retail.retailInventoryFilters.sortBy")}
          value={state.sort}
          options={sortOptions}
          onChange={(value) => apply(() => state.setSort(value as RetailCatalogSort))}
        />
        <label className={cn("col-span-2 flex min-h-11 items-center gap-2 text-sm", open ? "lg:order-2" : "lg:hidden")}>
          <Checkbox
            checked={state.showArchived}
            onCheckedChange={(value) => apply(() => state.setShowArchived(value === true))}
          />
          {t("retail.retailInventoryFilters.showArchivedItems")}
        </label>
      </div>
      <div className={cn(!open && "lg:hidden")}>
        <RetailReceiptFilterFields
          value={receiptFilters}
          onChange={(value) => apply(() => state.setReceiptFilters?.(value))}
        />
      </div>
    </div>
  );
}

export function RetailInventoryFilters({
  state,
  view,
  onView,
}: {
  state: State;
  view: CatalogView;
  onView: (view: CatalogView) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const [open, setOpen] = useState(false);
  const apply = (change: () => void) => {
    state.setPage(1);
    change();
  };
  const reset = () => apply(() => resetInventoryFilters(state));
  const filters = buildInventoryFilters(state);
  const active = filters.filter((filter) => filter.value !== filter.defaultValue);
  const receiptFilters = state.receiptFilters ?? EMPTY_RECEIPT_FILTERS;
  const hasReceiptFilters = Object.values(receiptFilters).some(Boolean);
  const count =
    active.length + Number(Boolean(state.search.trim())) + Number(state.showArchived) + Number(hasReceiptFilters);
  return (
    <section
      className="space-y-3 rounded-xl border bg-card p-3 sm:p-4"
      aria-label={t("retail.retailInventoryFilters.inventoryFilters")}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchField
          placeholder={t("retail.retailInventoryFilters.searchProductSkuBarcodeBrand")}
          aria-label={t("retail.retailInventoryFilters.searchRetailInventory")}
          value={state.search}
          onValueChange={(value) => apply(() => state.setSearch(value))}
          className="h-11 rounded-lg"
          wrapperClassName="min-w-0 flex-1"
        />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="flex-1"
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
          >
            <SlidersHorizontal className="me-2 h-4 w-4" /> {t("retail.retailInventoryFilters.filters")}
            {count ? " (" + count + ")" : ""}
          </Button>
          <CatalogViewToggle view={view} onView={onView} />
        </div>
      </div>
      <FilterFields state={state} filters={filters} receiptFilters={receiptFilters} open={open} apply={apply} />
      {hasReceiptFilters && (
        <p className="text-xs text-muted-foreground">
          {t("retail.retailInventoryFilters.showingCurrentStockOfVariantsReceived")}
        </p>
      )}
      <ActiveFilterChips state={state} active={active} apply={apply} reset={reset} />
    </section>
  );
}
