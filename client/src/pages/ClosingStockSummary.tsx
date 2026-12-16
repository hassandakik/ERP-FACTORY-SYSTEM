import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Package, ChevronRight, RefreshCw, Calendar } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { PeriodFilter, type PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useDateJump } from "@/hooks/use-date-jump";
import { ErpPage, formatErpFixedQuantity } from "@/erp-core";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { erpCompanyDataKey, erpRequestUrl, invalidateErpDataFamilies } from "@/erp-core/erpData";
import { EmptyState, LoadingRows } from "@/components/ui/display-state";
import { ErrorState } from "@/components/ui/page-state";
import { PageActions, financialNumberClassName } from "@/components/ui/page-shell";
import { cn } from "@/lib/utils";

import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { closingGroupColumns } from "@/pages/stock-ledger/stockBalanceColumnHeaders";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";

interface StockGroupSummary {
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

interface ClosingStockData {
  stockGroups: StockGroupSummary[];
  grandTotal: {
    quantity: number;
    rate: number;
    value: number;
  };
}

interface MutationError extends Error {
  _handledGlobally?: boolean;
}

function formatQty(value: number): string {
  if (value === 0) return "";
  return `${formatErpFixedQuantity(value)} BL`;
}

export default function ClosingStockSummary() {
  const [, navigate] = useLocation();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  // View Only and Create Only cannot carry stock forward as opening stock.
  const { allowed: canChangeExistingRecords } = useExistingRecordChangeAccess();
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(getDefaultPeriodValue("today"));
  useDateJump((date) => setPeriodFilter({ fromDate: date, toDate: date, preset: "custom" }));

  const closingQueryUrl = erpRequestUrl("/api/reports/closing-stock-summary", {
    fromDate: periodFilter.fromDate,
    toDate: periodFilter.toDate,
  });
  const { data, isLoading, isError, refetch } = useQuery<ClosingStockData>({
    queryKey: erpCompanyDataKey(closingQueryUrl, selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch(closingQueryUrl);
      if (!response.ok) throw new Error("Failed to fetch closing stock summary");
      return response.json();
    },
    enabled: selectedCompany?.id != null,
  });

  const { toast } = useToast();
  const [showCarryForwardDialog, setShowCarryForwardDialog] = useState(false);
  const [asOfDate, setAsOfDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));

  const carryForwardMutation = useCarryForwardMutation(toast, setShowCarryForwardDialog);

  const allGroups = data?.stockGroups ?? [];
  const groups = useLoadedTableColumnMenus(
    allGroups,
    closingGroupColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, periodFilter.fromDate, periodFilter.toDate]),
    "closing-stock-groups"
  );

  const handleGroupClick = (groupId: number, groupName: string) => {
    navigate(`/closing-stock/${groupId}?name=${encodeURIComponent(groupName)}`);
  };

  return (
    <ErpPage
      title="Closing Stock Summary"
      subtitle={`Current inventory values${selectedCompany?.name ? ` — ${selectedCompany.name}` : ""}`}
      icon={<Package className="h-5 w-5" />}
      headerActions={
        <PageActions>
          <PeriodFilter value={periodFilter} onChange={setPeriodFilter} data-testid="period-filter-closing-stock" />
          <RowsExportMenu
            title="Closing Stock Summary"
            rows={data?.stockGroups ?? []}
            columns={[
              { header: "Particulars", value: (group) => group.name },
              { header: "Quantity (BL)", value: (group) => group.closing.quantity || null, type: "number" },
              {
                header: "Rate",
                value: (group) => (group.closing.rate > 0 ? group.closing.rate : null),
                type: "number",
              },
              {
                header: "Value",
                value: (group) => (group.closing.value > 0 ? group.closing.value : null),
                type: "number",
              },
            ]}
            footer={
              data?.grandTotal
                ? ["Grand Total", data.grandTotal.quantity, data.grandTotal.rate, data.grandTotal.value]
                : undefined
            }
            resource="erp.inventory"
            period={{ from: periodFilter.fromDate, to: periodFilter.toDate }}
          />
          {canChangeExistingRecords && data?.grandTotal && data.grandTotal.value > 0 ? (
            <Button onClick={() => setShowCarryForwardDialog(true)} data-testid="button-carryforward-stock">
              <RefreshCw className="me-2 h-4 w-4" />
              Set as Opening Stock
            </Button>
          ) : null}
        </PageActions>
      }
    >
      <Dialog open={showCarryForwardDialog} onOpenChange={setShowCarryForwardDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set Closing Stock as Opening Stock</DialogTitle>
            <DialogDescription>
              Select a date to calculate inventory as of that date. This will replace the current opening stock values.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="as-of-date" className="flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                Calculate inventory as of date
              </Label>
              <Input
                id="as-of-date"
                type="date"
                value={asOfDate}
                onChange={(event) => setAsOfDate(event.target.value)}
                data-testid="input-as-of-date"
              />
              <p className="text-xs text-muted-foreground">
                The system will calculate what inventory was on this date by reversing transactions after it.
              </p>
            </div>
            <div className="space-y-2 border-t pt-4">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Company:</span>
                <span className="font-medium">{selectedCompany?.name}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Current Inventory Value:</span>
                <span className="font-mono font-medium tabular-nums">{formatAmount(data?.grandTotal?.value ?? 0)}</span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCarryForwardDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => carryForwardMutation.mutate(asOfDate)}
              disabled={carryForwardMutation.isPending}
              data-testid="button-confirm-carryforward"
            >
              {carryForwardMutation.isPending ? "Processing..." : "Set as Opening Stock"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {allGroups.length > 0 && (
        <ColumnFilterToolbar testId="closing-stock-groups-filters" label="Closing stock column filters">
          {closingGroupColumns.fields.map((field) => (
            <span key={field}>{groups.render(field, "desktop")}</span>
          ))}
        </ColumnFilterToolbar>
      )}
      {groups.active && (
        <FilteredNote
          shown={groups.filteredRows.length}
          total={allGroups.length}
          clear={groups.clear}
          testId="closing-stock-groups-filtered"
        />
      )}
      <Card className="overflow-hidden">
        {renderClosingStockSummaryDiv()}

        <ClosingStockGroupRows
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          groups={data ? groups.filteredRows : undefined}
          filteredOut={groups.active && allGroups.length > 0 && groups.filteredRows.length === 0}
          formatAmount={formatAmount}
          onOpenGroup={handleGroupClick}
        />

        {data?.grandTotal ? (
          <div className="border-t-2 border-primary bg-muted/50">
            <div className="grid grid-cols-2 p-2 font-bold sm:grid-cols-4 phone-land:grid-cols-2 sm:p-3">
              <div className="text-xs sm:text-sm">Grand Total</div>
              <div className={financialNumberClassName}>{formatErpFixedQuantity(data.grandTotal.quantity)} BL</div>
              <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
                {formatAmount(data.grandTotal.rate)}
              </div>
              <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
                {formatAmount(data.grandTotal.value)}
              </div>
            </div>
          </div>
        ) : null}
      </Card>
    </ErpPage>
  );
}

function useCarryForwardMutation(
  toast: ReturnType<typeof useToast>["toast"],
  setShowCarryForwardDialog: React.Dispatch<React.SetStateAction<boolean>>
) {
  return useMutation({
    mutationFn: async (date: string) => {
      const response = await apiRequest("POST", "/api/reports/carryforward-closing-stock", { asOfDate: date });
      return response.json();
    },
    onSuccess: (result) => {
      toast({ title: "Saved", description: result.message });
      setShowCarryForwardDialog(false);
      void invalidateErpDataFamilies(queryClient, [
        "/api/reports/closing-stock-summary",
        "/api/reports/opening-stock-summary",
      ]);
    },
    onError: (error: MutationError) => {
      if (error._handledGlobally) return;
      toast({
        title: "Failed",
        description: error.message || "Failed to carry forward closing stock",
        variant: "destructive",
      });
    },
  });
}

function renderClosingStockSummaryDiv() {
  return (
    <div className="bg-primary text-primary-foreground">
      <div className="grid grid-cols-2 p-2 text-xs font-semibold sm:grid-cols-4 phone-land:grid-cols-2 sm:p-3 sm:text-sm">
        <div>Particulars</div>
        <div className="hidden border-s border-primary-foreground/30 text-center sm:col-span-3 sm:block">
          Closing Balance
        </div>
        <div className="border-s border-primary-foreground/30 ps-2 text-end sm:hidden phone-land:block">Quantity</div>
      </div>
      <div className="grid grid-cols-2 px-2 pb-2 text-xs sm:grid-cols-4 phone-land:grid-cols-2 sm:px-3">
        <div />
        <div className="hidden border-s border-primary-foreground/30 ps-2 text-end sm:block">Quantity</div>
        <div className="hidden text-end sm:block">Rate</div>
        <div className="hidden text-end sm:block">Value</div>
      </div>
    </div>
  );
}

function ClosingStockGroupRows({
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
