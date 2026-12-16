// Extracted from ./ClosingStockSummary.tsx
import { Package, ChevronRight } from "lucide-react";
import { formatErpFixedQuantity } from "@/erp-core";
import { EmptyState, LoadingRows } from "@/components/ui/display-state";
import { ErrorState } from "@/components/ui/page-state";
import { financialNumberClassName } from "@/components/ui/page-shell";
import { cn } from "@/lib/utils";

export interface StockGroupSummary {
  id: number;
  code: string;
  name: string;
  closing: {
    quantity: number;
    rate: number;
    value: number;
  };
  itemCount: number;
}

function formatQty(value: number): string {
  if (value === 0) return "";
  return `${formatErpFixedQuantity(value)} BL`;
}

export function ClosingStockGroupRows({
  isLoading,
  isError,
  onRetry,
  groups,
  formatAmount,
  onOpenGroup,
  filteredOut,
}: {
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  groups: StockGroupSummary[] | undefined;
  formatAmount: (amount: number) => string;
  onOpenGroup: (groupId: number, groupName: string) => void;
  filteredOut: boolean;
}) {
  return (
    <div className="divide-y">
      {isLoading ? (
        <LoadingRows />
      ) : isError && !groups ? (
        <ErrorState onAction={onRetry} actionLabel="Try again" className="m-4" />
      ) : filteredOut ? (
        <p className="p-6 text-center text-sm text-muted-foreground">No rows match the column filters</p>
      ) : groups?.length ? (
        groups.map((group) => (
          <button
            type="button"
            key={group.id}
            className="grid w-full grid-cols-2 p-2 text-start hover-elevate focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:grid-cols-4 phone-land:grid-cols-2 sm:p-3"
            onClick={() => onOpenGroup(group.id, group.name)}
            data-testid={`row-stock-group-${group.id}`}
          >
            <span className="flex min-w-0 items-center gap-1 truncate text-xs font-medium sm:text-sm">
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
              <span className="truncate">{group.name}</span>
            </span>
            <span className={cn(financialNumberClassName, "text-sm")}>{formatQty(group.closing.quantity)}</span>
            <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
              {group.closing.rate > 0 ? formatAmount(group.closing.rate) : ""}
            </span>
            <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
              {group.closing.value > 0 ? formatAmount(group.closing.value) : ""}
            </span>
          </button>
        ))
      ) : (
        <EmptyState
          title="No closing stock data"
          description="Closing stock balances will appear here for the selected period once inventory values are available."
          icon={<Package className="h-5 w-5" />}
        />
      )}
    </div>
  );
}
