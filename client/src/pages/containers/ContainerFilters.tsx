import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Filter, X, ChevronDown, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Supplier } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import type { MessageParams } from "@shared/i18n/messageFormat";
import { containersCatalog, type ContainersMessageKey } from "@/i18n/catalog/containers";

interface ContainerFiltersProps {
  searchTerm: string;
  onSearchChange: (v: string) => void;
  statusFilter: string;
  onStatusChange: (v: string) => void;
  supplierFilter: string[];
  onSupplierFilterChange: (v: string[]) => void;
  suppliers: Supplier[];
  getSupplierName: (id: number) => string;
  onClearFilters: () => void;
  destinationFilter?: string[];
  onDestinationFilterChange?: (v: string[]) => void;
  destinationNames?: string[];
}

export function ContainerFilters({
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusChange,
  supplierFilter,
  onSupplierFilterChange,
  suppliers,
  getSupplierName,
  onClearFilters,
  destinationFilter = [],
  onDestinationFilterChange,
  destinationNames = [],
}: ContainerFiltersProps) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    /* Inline filter row */
    <div className="flex flex-wrap gap-2 items-center">
      <SearchField
        value={searchTerm}
        onValueChange={(value) => {
          if (value.trim() && !searchTerm.trim() && statusFilter === "OTW") onStatusChange("ALL");
          onSearchChange(value);
        }}
        placeholder={t("containers.searchContainer")}
        wrapperClassName="w-full min-w-0 sm:flex-1 sm:min-w-[200px]"
        data-testid="input-search-container"
      />
      <div className="flex w-full gap-1 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
        {(["ALL", "OTW", "OFFLOADED", "SOLD"] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={statusFilter === s ? "default" : "outline"}
            onClick={() => onStatusChange(s)}
            className="shrink-0"
            data-testid={`button-status-${s.toLowerCase()}`}
          >
            {s === "ALL" ? t("containers.all") : s === "OTW" ? "OTW" : s === "SOLD" ? "Sold" : t("containers.offloaded")}
          </Button>
        ))}
      </div>
      {suppliers.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="gap-1 max-w-full sm:max-w-xs"
              data-testid="select-supplier-filter"
            >
              <Filter className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {supplierFilter.length === 0
                  ? t("containers.allSuppliers")
                  : supplierFilter.length === 1
                    ? getSupplierName(Number(supplierFilter[0]))
                    : t("containers.suppliers", { count: String(supplierFilter.length) })}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[min(20rem,calc(100vw-1rem))]">
            {suppliers.map((supplier) => {
              const val = supplier.id.toString();
              const checked = supplierFilter.includes(val);
              return (
                <DropdownMenuCheckboxItem
                  key={supplier.id}
                  checked={checked}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={() =>
                    onSupplierFilterChange(checked ? supplierFilter.filter((v) => v !== val) : [...supplierFilter, val])
                  }
                >
                  <span className="truncate">{supplier.legalName}</span>
                </DropdownMenuCheckboxItem>
              );
            })}
            {supplierFilter.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-muted-foreground text-xs cursor-pointer justify-center"
                  onSelect={(e) => {
                    e.preventDefault();
                    onSupplierFilterChange([]);
                  }}
                >
                  {uiLabel("clearSelection")}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {onDestinationFilterChange && destinationNames.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="gap-1 max-w-full sm:max-w-xs"
              data-testid="select-destination-filter"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{destinationFilterLabel(destinationFilter, t)}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[min(20rem,calc(100vw-1rem))]">
            {destinationNames.map((name) => {
              const checked = destinationFilter.includes(name);
              return (
                <DropdownMenuCheckboxItem
                  key={name}
                  checked={checked}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={() =>
                    onDestinationFilterChange(
                      checked ? destinationFilter.filter((v) => v !== name) : [...destinationFilter, name]
                    )
                  }
                  data-testid={`option-destination-${name}`}
                >
                  <span className="truncate">{name}</span>
                </DropdownMenuCheckboxItem>
              );
            })}
            {destinationFilter.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-muted-foreground text-xs cursor-pointer justify-center"
                  onSelect={(e) => {
                    e.preventDefault();
                    onDestinationFilterChange([]);
                  }}
                >
                  {uiLabel("clearSelection")}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {(statusFilter !== "OTW" || supplierFilter.length > 0 || destinationFilter.length > 0 || searchTerm) && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            onClearFilters();
            onSearchChange("");
            onSupplierFilterChange([]);
            onDestinationFilterChange?.([]);
          }}
          data-testid="button-clear-filters"
        >
          <X className="h-4 w-4 me-1" />
          {t("containers.clear")}
        </Button>
      )}
    </div>
  );
}

function destinationFilterLabel(names: string[], t: (key: ContainersMessageKey, params?: MessageParams) => string) {
  if (names.length === 0) return t("containers.allDestinations");
  return names.length === 1 ? names[0] : t("containers.destinations", { count: String(names.length) });
}
