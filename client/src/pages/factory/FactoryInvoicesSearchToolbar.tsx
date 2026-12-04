// Extracted from ./FactoryInvoices.tsx
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SlidersHorizontal, ChevronDown, Filter } from "lucide-react";
import { cn } from "@/lib/utils";
import { InvoiceListExport } from "./factoryinvoices/InvoiceListExport";
import { SearchField } from "@/components/ui/search-field";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { InvoiceColumnKey } from "@/pages/factory/factoryinvoices/InvoiceOrderRowParts";
import type { TablePrefs } from "@/hooks/use-table-prefs";
import type { CustomerOrderGroup } from "@/pages/factory/factoryinvoices/invoiceCalculations";

export function FactoryInvoicesSearchToolbar({
  searchTerm,
  setSearchTerm,
  showMoreFilters,
  fromDate,
  toDate,
  setShowMoreFilters,
  visibleOptionalColumns,
  allowedInvoiceColumns,
  isColumnVisible,
  setColumnVisible,
  setTablePrefs,
  orderedCustomerGroups,
  formatDisplayDate,
}: {
  searchTerm: string;
  setSearchTerm: Dispatch<SetStateAction<string>>;
  showMoreFilters: boolean;
  fromDate: string;
  toDate: string;
  setShowMoreFilters: Dispatch<SetStateAction<boolean>>;
  visibleOptionalColumns: number;
  allowedInvoiceColumns: { key: InvoiceColumnKey; label: string }[];
  isColumnVisible: (key: InvoiceColumnKey) => boolean;
  setColumnVisible: (key: InvoiceColumnKey, visible: boolean) => void;
  setTablePrefs: (update: Partial<TablePrefs> | ((previous: TablePrefs) => TablePrefs)) => void;
  orderedCustomerGroups: CustomerOrderGroup[];
  formatDisplayDate: (date: Date | string) => string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-2.5">
      <SearchField
        value={searchTerm}
        onValueChange={setSearchTerm}
        placeholder="Search customer, booking info, agent, container..."
        wrapperClassName="min-w-[210px] flex-1"
        className="h-9 rounded-lg border-border/70 bg-background/80 text-xs"
        data-testid="input-invoice-search"
      />
      <Button
        size="sm"
        variant={showMoreFilters || fromDate || toDate ? "secondary" : "outline"}
        className="h-9 rounded-lg text-xs"
        onClick={() => setShowMoreFilters((value) => !value)}
        aria-expanded={showMoreFilters}
        data-testid="button-invoice-more-filters"
      >
        <Filter className="mr-1.5 h-3.5 w-3.5" /> More Filters
        <ChevronDown className={cn("ml-1.5 h-3.5 w-3.5 transition-transform", showMoreFilters && "rotate-180")} />
      </Button>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            className="h-9 rounded-lg text-xs"
            title="Choose visible invoice columns"
            data-testid="button-invoice-columns"
          >
            <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
            Columns{" "}
            <span className="ml-1 text-muted-foreground">
              ({visibleOptionalColumns}/{allowedInvoiceColumns.length})
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-64 p-3"
          aria-label="Visible columns"
          data-testid="invoice-columns-menu"
        >
          <div className="text-sm font-semibold">Visible columns</div>
          <p className="mt-0.5 text-xs text-muted-foreground">Your choices are saved on this device.</p>
          <div className="mt-3 max-h-72 space-y-1 overflow-y-auto">
            {allowedInvoiceColumns.map(({ key, label }) => (
              <label
                key={key}
                htmlFor={`invoice-column-${key}`}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60"
              >
                <Checkbox
                  id={`invoice-column-${key}`}
                  checked={isColumnVisible(key)}
                  onCheckedChange={(checked) => setColumnVisible(key, checked === true)}
                  data-testid={`checkbox-invoice-column-${key}`}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2">
            <span className="text-[11px] text-muted-foreground">Customer & Actions stay visible</span>
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0 text-xs"
              onClick={() => setTablePrefs((previous) => ({ ...previous, columns: {} }))}
              data-testid="button-invoice-show-all-columns"
            >
              Show all
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <InvoiceListExport
        orders={orderedCustomerGroups.flatMap((group) => group.orders)}
        isColumnVisible={isColumnVisible}
        formatDisplayDate={formatDisplayDate}
        period={{ from: fromDate, to: toDate }}
      />
    </div>
  );
}
