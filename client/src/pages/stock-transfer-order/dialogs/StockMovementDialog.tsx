import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "@/pages/stock-ledger/stockReportColumnMenus";
import { permittedStockHistoryFilterColumns } from "../../stocktransferorder/stockHistoryFilterScope";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { ExternalLink, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PeriodFilter, type PeriodFilterValue } from "@/components/ui/period-filter";
import { Skeleton } from "@/components/ui/skeleton";
import type { Location, StockItemData, StockMovementSummaryData } from "../../stocktransferorder/types";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import { activationProps } from "@/lib/keyboardActivation";
import { formatNumber } from "@/lib/format/numbers";

type StockMovementDialogProps = {
  formatAmount: (amount: number) => string;
  historyData: unknown;
  historyDialogOpen: boolean;
  historyItem: StockItemData | null;
  historyLoading: boolean;
  historyLocation: Location | null;
  historyPeriod: PeriodFilterValue;
  matrixRef: RefObject<HTMLDivElement | null>;
  navigate: (path: string) => void;
  setDetailDirection: Dispatch<SetStateAction<"in" | "out">>;
  setDetailMonth: Dispatch<SetStateAction<number>>;
  setDetailMonthName: Dispatch<SetStateAction<string>>;
  setDetailOpen: Dispatch<SetStateAction<boolean>>;
  setDetailYear: Dispatch<SetStateAction<number>>;
  setHistoryDialogOpen: Dispatch<SetStateAction<boolean>>;
  setHistoryPeriod: Dispatch<SetStateAction<PeriodFilterValue>>;
};

export function StockMovementDialog({
  formatAmount,
  historyData,
  historyDialogOpen,
  historyItem,
  historyLoading,
  historyLocation,
  historyPeriod,
  matrixRef,
  navigate,
  setDetailDirection,
  setDetailMonth,
  setDetailMonthName,
  setDetailOpen,
  setDetailYear,
  setHistoryDialogOpen,
  setHistoryPeriod,
}: StockMovementDialogProps) {
  const mobileCards = useMobileCardTable();
  const typedHistoryData = historyData as StockMovementSummaryData | undefined;
  const monthlyData = typedHistoryData?.monthlyData ?? [];
  const columns: StockReportColumn<NonNullable<StockMovementSummaryData["monthlyData"]>[number]>[] = buildStockMovementDialogColumns();
  const allowedColumns = permittedStockHistoryFilterColumns(columns, typedHistoryData?.costVisible, [
    "openingRate", "openingValue", "inwardRate", "inwardValue", "outwardRate", "outwardValue", "closingRate", "closingValue",
  ]);
  const menus = useStockReportColumnMenus(monthlyData, allowedColumns,
    JSON.stringify([historyItem?.id, historyLocation?.id, historyPeriod.fromDate, historyPeriod.toDate, historyDialogOpen]), "transfer-movement-monthly");
  const hasMovement = monthlyData.some(
    (month) => month.inwardQty > 0 || month.outwardQty > 0 || month.openingQty !== 0 || month.closingQty !== 0
  );
  const formatQty = (value: number) =>
    value === 0
      ? "—"
      : formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const formatRate = (value: number) =>
    value === 0
      ? "—"
      : formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatValue = (value: number) => (value === 0 ? "—" : formatAmount(value));

  return (
    <Dialog
      open={historyDialogOpen}
      onOpenChange={(open) => {
        setHistoryDialogOpen(open);
        if (!open) setTimeout(() => matrixRef.current?.focus(), 50);
      }}
    >
      <DialogContent className="max-w-7xl w-[95vw] flex flex-col" style={{ maxHeight: "90vh" }}>
        <DialogHeader>
          <DialogTitle>Stock Movement — {historyItem?.name}</DialogTitle>
          <DialogDescription className="flex items-center gap-1.5 text-sm">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            {historyLocation?.name}
          </DialogDescription>
        </DialogHeader>

        <div className="flex justify-end shrink-0 pb-1">
          <PeriodFilter value={historyPeriod} onChange={setHistoryPeriod} />
        </div>

        {!historyLoading && typedHistoryData && <StockReportColumnControls menus={menus} allSurfaces />}
        <div className="flex-1 overflow-auto min-h-0 border rounded-md">
          {historyLoading ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3, 4].map((value) => (
                <Skeleton key={value} className="h-9 w-full" />
              ))}
            </div>
          ) : !hasMovement ? (
            <div className="text-center py-12 text-muted-foreground text-sm">No stock movement for this period</div>
          ) : (
            <table
              {...mobileCards.tableProps}
              data-mobile-card-density="compact"
              className="w-full text-sm border-collapse md:min-w-[700px]"
            >
              <StockMovementTableHead />
              <tbody>
                {menus.filteredRows.length === 0 && <tr><td colSpan={13} className="py-6 text-center text-muted-foreground">No matching months.</td></tr>}
                {menus.filteredRows.map((month) => {
                  const active =
                    month.inwardQty > 0 || month.outwardQty > 0 || month.openingQty !== 0 || month.closingQty !== 0;
                  return (
                    <tr
                      key={month.month}
                      className={`border-b transition-colors ${active ? "" : "text-muted-foreground/50"}`}
                    >
                      <td className="font-medium px-3 py-2 border-e">{month.monthName}</td>
                      <td className="text-end px-3 py-2 tabular-nums border-e text-muted-foreground">
                        {formatQty(month.openingQty)}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums border-e text-muted-foreground">
                        {formatRate(month.openingRate)}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums border-e text-muted-foreground">
                        {formatValue(month.openingValue)}
                      </td>
                      <td
                        className={`text-end px-3 py-2 tabular-nums border-e text-success-soft-foreground font-medium ${month.inwardQty > 0 ? "cursor-pointer underline underline-offset-2 decoration-dotted hover:text-success-soft-foreground" : ""}`}
                        {...activationProps(
                          () => {
                            if (month.inwardQty <= 0) return;
                            setDetailYear(parseInt(historyPeriod.fromDate.slice(0, 4)));
                            setDetailMonth(month.month);
                            setDetailMonthName(month.monthName);
                            setDetailDirection("in");
                            setDetailOpen(true);
                          },
                          { role: null }
                        )}
                        title={month.inwardQty > 0 ? "Click to see individual transactions" : undefined}
                      >
                        {formatQty(month.inwardQty)}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums border-e text-success-soft-foreground">
                        {formatRate(month.inwardRate)}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums border-e text-success-soft-foreground">
                        {formatValue(month.inwardValue)}
                      </td>
                      <td
                        className={`text-end px-3 py-2 tabular-nums border-e text-destructive-soft-foreground font-medium ${month.outwardQty > 0 ? "cursor-pointer underline underline-offset-2 decoration-dotted hover:text-destructive-soft-foreground" : ""}`}
                        {...activationProps(
                          () => {
                            if (month.outwardQty <= 0) return;
                            setDetailYear(parseInt(historyPeriod.fromDate.slice(0, 4)));
                            setDetailMonth(month.month);
                            setDetailMonthName(month.monthName);
                            setDetailDirection("out");
                            setDetailOpen(true);
                          },
                          { role: null }
                        )}
                        title={month.outwardQty > 0 ? "Click to see individual transactions" : undefined}
                      >
                        {formatQty(month.outwardQty)}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums border-e text-destructive-soft-foreground">
                        {formatRate(month.outwardRate)}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums border-e text-destructive-soft-foreground">
                        {formatValue(month.outwardValue)}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums font-semibold text-foreground">
                        {formatQty(month.closingQty)}
                      </td>
                      <td className="text-end px-3 py-2 tabular-nums font-medium">{formatRate(month.closingRate)}</td>
                      <td className="text-end px-3 py-2 tabular-nums font-medium">
                        {formatValue(month.closingValue)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {typedHistoryData?.grandTotal && (
                <tfoot className="sticky bottom-0 z-10">
                  <tr className="bg-muted font-bold border-t-2">
                    <td className="px-3 py-2 border-e">Total</td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-muted-foreground">
                      {formatQty(typedHistoryData.grandTotal.openingQty)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-muted-foreground">
                      {formatRate(typedHistoryData.grandTotal.openingRate)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-muted-foreground">
                      {formatValue(typedHistoryData.grandTotal.openingValue)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-success-soft-foreground">
                      {formatQty(typedHistoryData.grandTotal.inwardQty)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-success-soft-foreground">
                      {formatRate(typedHistoryData.grandTotal.inwardRate)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-success-soft-foreground">
                      {formatValue(typedHistoryData.grandTotal.inwardValue)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-destructive-soft-foreground">
                      {formatQty(typedHistoryData.grandTotal.outwardQty)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-destructive-soft-foreground">
                      {formatRate(typedHistoryData.grandTotal.outwardRate)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums border-e text-destructive-soft-foreground">
                      {formatValue(typedHistoryData.grandTotal.outwardValue)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums text-foreground">
                      {formatQty(typedHistoryData.grandTotal.closingQty)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums">
                      {formatRate(typedHistoryData.grandTotal.closingRate)}
                    </td>
                    <td className="text-end px-3 py-2 tabular-nums">
                      {formatValue(typedHistoryData.grandTotal.closingValue)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </div>

        {renderButtonHistoryClose(setHistoryDialogOpen, historyLocation, historyItem, navigate)}
      </DialogContent>
    </Dialog>
  );
}

function renderButtonHistoryClose(
  setHistoryDialogOpen: React.Dispatch<React.SetStateAction<boolean>>,
  historyLocation: StockMovementDialogProps["historyLocation"],
  historyItem: StockMovementDialogProps["historyItem"],
  navigate: (path: string) => void
) {
  return (
    <DialogFooter className="shrink-0 pt-2">
      <Button variant="outline" onClick={() => setHistoryDialogOpen(false)} data-testid="button-history-close">
        Close
      </Button>
      <Button
        variant="default"
        data-testid="button-history-open-full"
        onClick={() => {
          if (!historyLocation || !historyItem) return;
          navigate(`/locations/${historyLocation.id}/stock-items/${historyItem.id}/history`);
          setHistoryDialogOpen(false);
        }}
      >
        <ExternalLink className="h-4 w-4 me-1.5" />
        Open full history
      </Button>
    </DialogFooter>
  );
}

function buildStockMovementDialogColumns(): StockReportColumn<
  NonNullable<StockMovementSummaryData["monthlyData"]>[number]
>[] {
  return [
    { id: "month", label: "Month", kind: "text", value: (r) => r.monthName },
    { id: "openingQty", label: "Opening Qty", kind: "number", value: (r) => r.openingQty },
    { id: "openingRate", label: "Opening Rate", kind: "number", value: (r) => r.openingRate },
    { id: "openingValue", label: "Opening Value", kind: "number", value: (r) => r.openingValue },
    { id: "inwardQty", label: "Stock In Qty", kind: "number", value: (r) => r.inwardQty },
    { id: "inwardRate", label: "Stock In Rate", kind: "number", value: (r) => r.inwardRate },
    { id: "inwardValue", label: "Stock In Value", kind: "number", value: (r) => r.inwardValue },
    { id: "outwardQty", label: "Stock Out Qty", kind: "number", value: (r) => r.outwardQty },
    { id: "outwardRate", label: "Stock Out Rate", kind: "number", value: (r) => r.outwardRate },
    { id: "outwardValue", label: "Stock Out Value", kind: "number", value: (r) => r.outwardValue },
    { id: "closingQty", label: "Closing Qty", kind: "number", value: (r) => r.closingQty },
    { id: "closingRate", label: "Closing Rate", kind: "number", value: (r) => r.closingRate },
    { id: "closingValue", label: "Closing Value", kind: "number", value: (r) => r.closingValue },
  ];
}

function StockMovementTableHead() {
  return (
    <thead className="sticky top-0 z-10">
      <tr className="bg-muted border-b">
        <th rowSpan={2} className="text-start align-bottom px-3 py-2 border-e font-semibold w-28">
          Month
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-muted-foreground">
          Opening
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-success-soft-foreground">
          Stock In
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-destructive-soft-foreground">
          Stock Out
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 font-semibold text-primary">
          Closing
        </th>
      </tr>
      <tr className="bg-muted/70 border-b text-xs">
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">Qty</th>
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">Rate</th>
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">Value</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">Qty</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">Rate</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">Value</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">Qty</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">Rate</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">Value</th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">Qty</th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">Rate</th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">Value</th>
      </tr>
    </thead>
  );
}
