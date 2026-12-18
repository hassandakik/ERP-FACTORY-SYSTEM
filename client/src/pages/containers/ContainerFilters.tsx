import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Filter, X, ChevronDown, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Supplier } from "@shared/schema";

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
  return (
    /* Inline filter row */
    <div className="flex flex-wrap gap-2 items-center">
      <SearchField
        value={searchTerm}
        onValueChange={onSearchChange}
        placeholder="Search by container number..."
        wrapperClassName="w-full min-w-0 sm:flex-1 sm:min-w-[200px]"
        data-testid="input-search-container"
      />
      <div className="flex w-full gap-1 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
        {(["ALL", "OTW", "OFFLOADED"] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={statusFilter === s ? "default" : "outline"}
            onClick={() => onStatusChange(s)}
            className="shrink-0"
            data-testid={`button-status-${s.toLowerCase()}`}
          >
            {s === "ALL" ? "All" : s === "OTW" ? "OTW" : "Offloaded"}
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
                  ? "All Suppliers"
                  : supplierFilter.length === 1
                    ? getSupplierName(Number(supplierFilter[0]))
                    : `${supplierFilter.length} Suppliers`}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[min(20rem,calc(100vw-1rem))]">
            {suppliers.map((supplier) => {
              const val = supplier.id.toString();
              const checked = supplierFilter.includes(val);
              return (
                <DropdownMenuItem
                  key={supplier.id}
                  className="flex items-center gap-2 cursor-pointer"
                  onSelect={(e) => {
                    e.preventDefault();
                    onSupplierFilterChange(
                      checked ? supplierFilter.filter((v) => v !== val) : [...supplierFilter, val]
                    );
                  }}
                >
                  <Checkbox checked={checked} className="pointer-events-none" />
                  <span className="truncate">{supplier.legalName}</span>
                </DropdownMenuItem>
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
              <span className="truncate">
                {destinationFilter.length === 0
                  ? "All Destinations"
                  : destinationFilter.length === 1
                    ? destinationFilter[0]
                    : `${destinationFilter.length} Destinations`}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[min(20rem,calc(100vw-1rem))]">
            {destinationNames.map((name) => {
              const checked = destinationFilter.includes(name);
              return (
                <DropdownMenuItem
                  key={name}
                  className="flex items-center gap-2 cursor-pointer"
                  onSelect={(e) => {
                    e.preventDefault();
                    onDestinationFilterChange(
                      checked ? destinationFilter.filter((v) => v !== name) : [...destinationFilter, name]
                    );
                  }}
                  data-testid={`option-destination-${name}`}
                >
                  <Checkbox checked={checked} className="pointer-events-none" />
                  <span className="truncate">{name}</span>
                </DropdownMenuItem>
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
          Clear
        </Button>
      )}
    </div>
  );
}
