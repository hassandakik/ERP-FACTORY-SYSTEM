import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Filter, SlidersHorizontal } from "lucide-react";

import type { ShippingColId } from "../types";
import { SHIPPING_COLS } from "../utils";
import { SearchField } from "@/components/ui/search-field";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

interface ShippingToolbarProps {
  search: string;
  onSearch: (value: string) => void;
  filterStatus: string;
  onFilterStatus: (value: string) => void;
  destinationFilter: string;
  onDestinationFilter: (value: string) => void;
  destinations: string[];
  shippingCompanyFilter: string;
  onShippingCompanyFilter: (value: string) => void;
  shippingCompanies: string[];
  showFilters: boolean;
  onToggleFilters: () => void;
  hasActiveFilters: boolean;
  colVis: Record<ShippingColId, boolean>;
  toggleCol: (id: ShippingColId) => void;
  showAllCols: () => void;
  hiddenCount: number;
  /** The page's export menu, shown after the column picker. */
  exportMenu?: ReactNode;
}

/** Compact search, status/destination/company selects, filter toggle and column picker of the shipping page. */
const STATUS_SELECT = {
  get "aria-label"() {
    return factoryLoadingText("factory-loading.status");
  },
  "data-testid": "shipping-select-status",
} as const;
const DESTINATION_SELECT = {
  get "aria-label"() {
    return factoryLoadingText("factory-loading.destination");
  },
  "data-testid": "shipping-select-destination",
} as const;
const COMPANY_SELECT = {
  get "aria-label"() {
    return factoryLoadingText("factory-loading.shippingCo");
  },
  "data-testid": "shipping-select-company",
} as const;

export function ShippingToolbar({
  search,
  onSearch,
  filterStatus,
  onFilterStatus,
  destinationFilter,
  onDestinationFilter,
  destinations,
  shippingCompanyFilter,
  onShippingCompanyFilter,
  shippingCompanies,
  showFilters,
  onToggleFilters,
  hasActiveFilters,
  colVis,
  toggleCol,
  showAllCols,
  hiddenCount,
  exportMenu,
}: ShippingToolbarProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card p-2.5 shadow-sm dark:bg-[hsl(var(--factory-hue)_50%_13%)]">
      <SearchField
        placeholder={t("factory-loading.searchInvoiceClientContainer")}
        wrapperClassName="min-w-[200px] flex-[2_1_260px]"
        className="h-9 rounded-lg bg-background/80 text-xs"
        value={search}
        onValueChange={onSearch}
        data-testid="input-search"
      />
      <Select value={filterStatus} onValueChange={onFilterStatus}>
        <SelectTrigger className="h-9 min-w-[110px] flex-[1_1_110px] rounded-lg text-xs" {...STATUS_SELECT}>
          <SelectValue placeholder={t("factory-loading.allStatuses2")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("factory-loading.allStatuses2")}</SelectItem>
          <SelectItem value="LOADING">{t("factory-loading.loading2")}</SelectItem>
          <SelectItem value="VERIFIED">{t("factory-loading.verified")}</SelectItem>
          <SelectItem value="FINALIZED">{t("factory-loading.finalized")}</SelectItem>
          <SelectItem value="DRAFT">{t("factory-loading.draft")}</SelectItem>
          <SelectItem value="CANCELLED">{t("factory-loading.cancelled")}</SelectItem>
        </SelectContent>
      </Select>
      <Select value={destinationFilter} onValueChange={onDestinationFilter}>
        <SelectTrigger className="h-9 min-w-[125px] flex-[1_1_125px] rounded-lg text-xs" {...DESTINATION_SELECT}>
          <SelectValue placeholder={t("factory-loading.allDestinations")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("factory-loading.allDestinations")}</SelectItem>
          {destinations.map((value) => (
            <SelectItem key={value} value={value}>
              {value}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={shippingCompanyFilter} onValueChange={onShippingCompanyFilter}>
        <SelectTrigger className="h-9 min-w-[130px] flex-[1_1_130px] rounded-lg text-xs" {...COMPANY_SELECT}>
          <SelectValue placeholder={t("factory-loading.allShippingCompanies")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("factory-loading.allShippingCompanies")}</SelectItem>
          {shippingCompanies.map((value) => (
            <SelectItem key={value} value={value}>
              {value}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant={showFilters ? "secondary" : "outline"}
        className="h-9 rounded-lg text-xs"
        onClick={onToggleFilters}
        data-testid="button-toggle-filters"
      >
        <Filter className="h-4 w-4 me-1" />
        {t("factory-loading.filters")}
        {hasActiveFilters && <span className="ms-1 h-2 w-2 rounded-full bg-primary inline-block" />}
      </Button>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" className="h-9 rounded-lg text-xs" data-testid="button-toggle-columns">
            <SlidersHorizontal className="h-4 w-4 me-1" />
            {t("factory-loading.columns")}
            {hiddenCount > 0 && (
              <span className="ms-1 text-xs bg-primary text-primary-foreground rounded-full px-1.5 py-0.5 leading-none">
                {hiddenCount}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-60 max-h-[min(75vh,540px)] overflow-y-auto p-2">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {t("factory-loading.showHideColumns")}
            </p>
            <ShowAllButton showAllCols={showAllCols} />
          </div>
          <div className="space-y-0.5">
            {SHIPPING_COLS.map((col) => (
              <label
                key={col.id}
                className="flex items-center gap-2 px-2 py-1.5 rounded-md hover-elevate cursor-pointer text-sm"
                data-testid={`col-toggle-${col.id}`}
              >
                <Checkbox checked={colVis[col.id]} onCheckedChange={() => toggleCol(col.id)} />
                {col.label}
              </label>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      {exportMenu}
    </div>
  );
}

function ShowAllButton({ showAllCols }: { showAllCols: ShippingToolbarProps["showAllCols"] }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 px-2 text-xs"
      onClick={showAllCols}
      data-testid="button-show-all-columns"
    >
      {t("factory-loading.showAll")}
    </Button>
  );
}
