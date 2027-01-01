// Extracted from ./PosTransferOrders.tsx
import type { Dispatch, SetStateAction } from "react";
import { CalendarIcon, X } from "lucide-react";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { Button } from "@/components/ui/button";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { SearchField } from "@/components/ui/search-field";
import { posCatalog } from "@/i18n/catalog/pos";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import type { usePosTransferOrdersState } from "./usePosTransferOrdersState";
import { TransferStatusFilter } from "./postransferorders/components/TransferStatusFilter";

type TransferOrderFiltersProps = Pick<
  ReturnType<typeof usePosTransferOrdersState>,
  | "clearFilters"
  | "dateFilter"
  | "hasFilters"
  | "search"
  | "setDateFilter"
  | "setSearch"
  | "setStatusFilter"
  | "statusFilter"
>;

/** The date and search stay in view on phones; the status waits behind the Filters button. */
export function TransferOrderFilters({
  clearFilters,
  dateFilter,
  hasFilters,
  search,
  setDateFilter,
  setSearch,
  setStatusFilter,
  statusFilter,
}: TransferOrderFiltersProps) {
  const { t } = useModuleTranslation(posCatalog);
  const date = <TransferDateFilter dateFilter={dateFilter} setDateFilter={setDateFilter} />;
  const searchField = (
    <div className="min-w-0 space-y-1 sm:col-span-2 lg:col-span-1">
      <label htmlFor="pos-transfer-list-search" className="text-xs font-medium text-muted-foreground">
        {t("pos.posTransferOrders.search")}
      </label>
      <SearchField
        id="pos-transfer-list-search"
        placeholder={t("pos.posTransferOrders.voucherNumberOrItem")}
        value={search}
        onValueChange={setSearch}
        className="pos-orders-control min-h-11 text-base sm:min-h-11 lg:min-h-10 lg:text-sm"
        data-testid="input-list-search"
      />
    </div>
  );
  return (
    <MobileFilters
      label={t("pos.posTransferOrders.transferOrderFilters")}
      primary={date}
      quick={searchField}
      className="items-end"
      activeCount={statusFilter === "all" ? 0 : 1}
      canClear={hasFilters}
      onClear={clearFilters}
      data-testid="pos-transfer-filters"
    >
      {(layout) =>
        layout === "sheet" ? (
          <TransferStatusFilter value={statusFilter} onChange={setStatusFilter} />
        ) : (
          <div
            role="search"
            aria-label={t("pos.posTransferOrders.transferOrderFilters")}
            className="pos-orders-filters grid min-w-0 grid-cols-1 gap-3 rounded-2xl border p-3 sm:grid-cols-2 lg:grid-cols-[10rem_9rem_minmax(12rem,1fr)_auto] lg:items-end"
          >
            {date}
            <TransferStatusFilter value={statusFilter} onChange={setStatusFilter} />
            {searchField}
            <Button
              variant="outline"
              onClick={clearFilters}
              disabled={!hasFilters}
              className="pos-orders-clear min-h-11 w-full gap-1.5 sm:col-span-2 lg:col-span-1 lg:min-h-10 lg:w-auto"
              data-testid="button-clear-filters"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              {t("pos.posTransferOrders.clear")}
            </Button>
          </div>
        )
      }
    </MobileFilters>
  );
}

function TransferDateFilter({
  dateFilter,
  setDateFilter,
}: {
  dateFilter: string;
  setDateFilter: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor="pos-transfer-date-filter" className="text-xs font-medium text-muted-foreground">
        {t("pos.posTransferOrders.date")}
      </label>
      <div className="relative min-w-0">
        <CalendarIcon className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <BrowseDateNavigation value={dateFilter} onChange={setDateFilter} scopeKey="pos-transfer-filter">
          <input
            id="pos-transfer-date-filter"
            type="date"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
            className="pos-orders-control min-h-11 w-full min-w-0 rounded-lg border bg-background ps-10 pe-2 text-base outline-hidden focus:ring-2 focus:ring-ring lg:min-h-10 lg:text-sm"
            data-testid="input-date-filter"
          />
        </BrowseDateNavigation>
      </div>
    </div>
  );
}
