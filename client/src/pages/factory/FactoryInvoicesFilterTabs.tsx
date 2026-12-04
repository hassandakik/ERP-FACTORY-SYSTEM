// Extracted from ./FactoryInvoices.tsx
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StatusFilter } from "@/pages/factory/factoryinvoices/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CustomerOrder } from "@/pages/factory/factoryinvoices/types";
import type { Customer } from "@/pages/factory/factoryinvoices/types";

export function FactoryInvoicesFilterTabs({
  statusFilters,
  statusFilter,
  setStatusFilter,
  scopedOrders,
  showHidden,
  setShowHidden,
  customerFilter,
  setCustomerFilter,
  customers,
}: {
  statusFilters: { key: StatusFilter; label: string; count: number }[];
  statusFilter: StatusFilter;
  setStatusFilter: Dispatch<SetStateAction<StatusFilter>>;
  scopedOrders: CustomerOrder[];
  showHidden: boolean;
  setShowHidden: Dispatch<SetStateAction<boolean>>;
  customerFilter: string;
  setCustomerFilter: Dispatch<SetStateAction<string>>;
  customers: Customer[];
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/60 bg-blue-500/[0.025] px-3 py-3">
      <div className="flex flex-wrap items-center gap-1.5" data-testid="filter-tabs">
        {statusFilters.map((f) => (
          <Button
            key={f.key}
            variant={statusFilter === f.key ? "default" : "outline"}
            size="sm"
            onClick={() => setStatusFilter(f.key)}
            data-testid={`button-filter-${f.key.toLowerCase()}`}
            className={cn(
              "h-9 rounded-lg border px-3 text-xs font-semibold",
              statusFilter === f.key &&
                (f.key === "LOADING"
                  ? "border-blue-500 bg-blue-600 text-white hover:bg-blue-500"
                  : f.key === "VERIFIED"
                    ? "border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-500"
                    : "border-violet-500 bg-violet-600 text-white hover:bg-violet-500")
            )}
          >
            {f.label} <span className="ml-1 opacity-70">({f.count})</span>
          </Button>
        ))}
        <Button
          variant={statusFilter === "ALL" ? "secondary" : "ghost"}
          size="sm"
          onClick={() => setStatusFilter("ALL")}
          data-testid="button-filter-all"
          className="h-9 rounded-lg border px-3 text-xs font-semibold"
        >
          All ({scopedOrders.length})
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant={showHidden ? "secondary" : "ghost"}
          size="sm"
          onClick={() => setShowHidden((v) => !v)}
          data-testid="button-toggle-show-hidden"
          className="h-9 rounded-lg px-3 text-xs gap-1.5"
          title={showHidden ? "Hide hidden loadings" : "Show hidden loadings"}
        >
          {showHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {showHidden ? "Showing hidden" : "Show hidden"}
        </Button>
        <div className="w-44 sm:w-48">
          <Select value={customerFilter} onValueChange={setCustomerFilter}>
            <SelectTrigger
              className="h-9 rounded-lg text-xs"
              aria-label="Customer"
              data-testid="select-customer-filter"
            >
              <SelectValue placeholder="All customers" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Customers</SelectItem>
              {customers.map((c) => (
                <SelectItem key={c.id} value={c.id.toString()} data-testid={`select-customer-option-${c.id}`}>
                  {c.legalName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
