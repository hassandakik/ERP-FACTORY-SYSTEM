import { ActiveFilterChips, StockToggle } from "./InventoryFilterChips";
import { useState } from "react";
import { ScanLine, Grid2X2, List, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetClose } from "@/components/ui/sheet";
import { RetailCatalogColumnFilter } from "./RetailCatalogColumnFilter";

import { type RetailCatalogSort } from "./retailInventoryTypes";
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
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";

type State = ReturnType<typeof useRetailInventoryState>;
type CatalogView = "grid" | "table";

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <select
        className="h-11 w-full min-w-0 rounded-lg border bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
    </label>
  );
}

function CatalogViewToggle({ view, onView }: { view: CatalogView; onView: (view: CatalogView) => void }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <ToggleGroup className="ms-auto" aria-label={t("retail.retailInventoryFilters.catalogView")}>
      <ToggleGroupItem pressed={view === "grid"} onClick={() => onView("grid")}>
        <Grid2X2 className="h-4 w-4" /> <span className="sr-only">{t("retail.retailInventoryFilters.grid")}</span>
      </ToggleGroupItem>
      <ToggleGroupItem pressed={view === "table"} onClick={() => onView("table")}>
        <List className="h-4 w-4" /> <span className="sr-only">{t("retail.retailInventoryFilters.table")}</span>
      </ToggleGroupItem>
    </ToggleGroup>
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

  const apply = (change: () => void) => {
    state.setPage(1);
    change();
  };
  const reset = () =>
    apply(() => {
      resetInventoryFilters(state);
      state.setHeaderFilters?.("");
    });
  const filters = buildInventoryFilters(state);
  const active = filters.filter((filter) => filter.value !== filter.defaultValue);
  const receiptFilters = state.receiptFilters ?? EMPTY_RECEIPT_FILTERS;
  const hasReceiptFilters = Object.values(receiptFilters).some(Boolean);
  const count =
    active.length +
    Number(Boolean(state.search.trim())) +
    Number(state.showArchived) +
    Number(hasReceiptFilters) +
    Number(Boolean(state.headerFilters));
  return (
    <section
      className="sticky top-0 z-30 space-y-2 bg-background/95 py-2 backdrop-blur"
      aria-label={t("retail.retailInventoryFilters.inventoryFilters")}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <SearchField
            placeholder={t("retail.retailInventoryFilters.searchProductSkuBarcodeBrand")}
            aria-label={t("retail.retailInventoryFilters.searchRetailInventory")}
            value={state.search}
            onValueChange={(value) => apply(() => state.setSearch(value))}
            className="h-12 rounded-xl bg-card pe-12 text-base"
            wrapperClassName="min-w-0 flex-1"
          />
          {!state.search && (
            <ScanLine
              aria-hidden="true"
              className="pointer-events-none absolute end-4 top-3.5 size-5 text-muted-foreground"
            />
          )}
        </div>
        <div className="flex items-center gap-2">
          <InventoryDrawer state={state} count={count} filters={filters} apply={apply} reset={reset} />
          <InventorySort state={state} />
          <CatalogViewToggle view={view} onView={onView} />
        </div>
      </div>
      <span className="sr-only" aria-live="polite">
        {state.catalogPending
          ? t("retail.updating")
          : state.catalogFailed
            ? t("retail.unavailable")
            : retailText("retail.numberProductsFound", { number: state.catalogPage?.total ?? 0 })}
      </span>
      {hasReceiptFilters && (
        <p className="text-xs text-muted-foreground">
          {t("retail.retailInventoryFilters.showingCurrentStockOfVariantsReceived")}
        </p>
      )}
      {count > 0 && <ActiveFilterChips state={state} active={active} apply={apply} reset={reset} />}
    </section>
  );
}

function InventoryDrawer({
  state,
  count,
  filters,
  apply,
  reset,
}: {
  state: State;
  count: number;
  filters: InventoryFilter[];
  apply: (change: () => void) => void;
  reset: () => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const receiptFilters = state.receiptFilters ?? EMPTY_RECEIPT_FILTERS;
  return (
    <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="h-11 flex-1 rounded-xl">
          <SlidersHorizontal className="me-2 h-4 w-4" /> {t("retail.retailInventoryFilters.filters")}
          {count ? " (" + count + ")" : ""}
        </Button>
      </SheetTrigger>
      <SheetContent className="max-w-lg" aria-describedby={undefined} data-testid="retail-inventory-filter-panel">
        <SheetHeader>
          <SheetTitle>{t("retail.retailInventoryFilters.inventoryFilters")}</SheetTitle>
        </SheetHeader>
        <FilterGrid filters={filters} apply={apply} state={state} />
        <RetailReceiptFilterFields
          value={receiptFilters}
          onChange={(value) => {
            apply(() => state.setReceiptFilters?.(value));
            setFiltersOpen(false);
          }}
        />
        <StockToggle state={state} apply={apply} />
        <details className="rounded-xl border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            {t("retail.retailInventoryCatalog.productInventoryColumnFilters")}
          </summary>
          <PhoneFilterRow className="mt-2 gap-2">
            {(["product", "variants", "units", "location", "minSellingPrice", "maxSellingPrice"] as const).map(
              (field) => (
                <RetailCatalogColumnFilter key={field} state={state} field={field} surface="mobile" />
              )
            )}
          </PhoneFilterRow>
        </details>
        <div className="sticky bottom-0 mt-auto flex gap-2 bg-background py-2">
          <Button variant="outline" onClick={reset}>
            {t("retail.retailInventoryFilters.clearAll")}
          </Button>
          <SheetClose asChild>
            <Button className="flex-1">{t("retail.retailSackOffloadDialog.done")}</Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function FilterGrid({
  filters,
  apply,
  state,
}: {
  filters: InventoryFilter[];
  apply: (change: () => void) => void;
  state: State;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="grid grid-cols-2 gap-3">
      {filters.map((filter) => (
        <FilterSelect
          key={filter.label}
          label={filter.label}
          value={filter.value}
          options={filter.options}
          onChange={(value) => apply(() => filter.change(value))}
        />
      ))}
      <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm">
        <Checkbox
          checked={state.showArchived}
          onCheckedChange={(value) => apply(() => state.setShowArchived(value === true))}
        />
        {t("retail.retailInventoryFilters.showArchivedItems")}
      </label>
    </div>
  );
}
function InventorySort({ state }: { state: State }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <select
      className="h-11 min-w-0 max-w-40 flex-1 rounded-xl border bg-card px-2 text-sm sm:flex-auto"
      aria-label={t("retail.retailInventoryFilters.sortBy")}
      value={state.sort}
      onChange={(e) => {
        state.setPage(1);
        state.setSort(e.target.value as RetailCatalogSort);
      }}
    >
      {sortOptions.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
