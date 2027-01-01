import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "@/pages/stock-ledger/stockReportColumnMenus";
import { permittedStockHistoryFilterColumns } from "../stockHistoryFilterScope";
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
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { type PeriodFilterValue } from "@/components/ui/period-filter";
import { Skeleton } from "@/components/ui/skeleton";
import type { Location, MonthlyStockMovement, StockItemData, StockMovementSummaryData } from "../types";
import { StockMovementTable } from "./StockMovementTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  stockTransferOrderCatalog,
  stockTransferOrderText,
  StockTransferOrderMessage,
} from "@/i18n/catalog/stock-transfer-order";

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

export function StockMovementDialog(props: StockMovementDialogProps) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const typedHistoryData = props.historyData as StockMovementSummaryData | undefined;
  const monthlyData = typedHistoryData?.monthlyData ?? [];
  const columns: StockReportColumn<NonNullable<StockMovementSummaryData["monthlyData"]>[number]>[] =
    buildStockMovementDialogColumns();
  const allowedColumns = permittedStockHistoryFilterColumns(columns, typedHistoryData?.costVisible, [
    "openingRate",
    "openingValue",
    "inwardRate",
    "inwardValue",
    "outwardRate",
    "outwardValue",
    "closingRate",
    "closingValue",
  ]);
  const menus = useStockReportColumnMenus(
    monthlyData,
    allowedColumns,
    JSON.stringify([
      props.historyItem?.id,
      props.historyLocation?.id,
      props.historyPeriod.fromDate,
      props.historyPeriod.toDate,
      props.historyDialogOpen,
    ]),
    "transfer-movement-monthly"
  );
  const hasMovement = monthlyData.some(
    (month) => month.inwardQty > 0 || month.outwardQty > 0 || month.openingQty !== 0 || month.closingQty !== 0
  );
  const openDetail = (month: MonthlyStockMovement, direction: "in" | "out") => {
    props.setDetailYear(parseInt(props.historyPeriod.fromDate.slice(0, 4)));
    props.setDetailMonth(month.month);
    props.setDetailMonthName(month.monthName);
    props.setDetailDirection(direction);
    props.setDetailOpen(true);
  };

  return (
    <Dialog
      open={props.historyDialogOpen}
      onOpenChange={(open) => {
        props.setHistoryDialogOpen(open);
        if (!open) setTimeout(() => props.matrixRef.current?.focus(), 50);
      }}
    >
      <DialogContent className="max-w-7xl w-[95vw] flex flex-col" style={{ maxHeight: "90vh" }}>
        <DialogHeader>
          <DialogTitle>{tNode("stock-transfer-order.stockMovement", { name: props.historyItem?.name })}</DialogTitle>
          <DialogDescription className="flex items-center gap-1.5 text-sm">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            {props.historyLocation?.name}
          </DialogDescription>
        </DialogHeader>

        <div className="flex justify-end shrink-0 pb-1">
          <ReportPeriodFilter value={props.historyPeriod} onChange={props.setHistoryPeriod} />
        </div>

        {!props.historyLoading && typedHistoryData && <StockReportColumnControls menus={menus} allSurfaces />}
        {props.historyLoading ? (
          <div className="flex-1 space-y-2 overflow-auto min-h-0 border rounded-md p-4">
            {[1, 2, 3, 4].map((value) => (
              <Skeleton key={value} className="h-9 w-full" />
            ))}
          </div>
        ) : !hasMovement ? (
          <div className="flex-1 min-h-0 border rounded-md text-center py-12 text-muted-foreground text-sm">
            {t("stock-transfer-order.noStockMovementFor")}
          </div>
        ) : (
          <StockMovementTable
            rows={menus.filteredRows}
            grandTotal={typedHistoryData?.grandTotal}
            formatAmount={props.formatAmount}
            onOpenDetail={openDetail}
          />
        )}

        {renderButtonHistoryClose(props.setHistoryDialogOpen, props.historyLocation, props.historyItem, props.navigate)}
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
        <StockTransferOrderMessage k="stock-transfer-order.close" />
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
        <StockTransferOrderMessage k="stock-transfer-order.openFullHistory" />
      </Button>
    </DialogFooter>
  );
}

type MonthlyMovementColumn = StockReportColumn<NonNullable<StockMovementSummaryData["monthlyData"]>[number]>;

function buildStockMovementDialogColumns(): MonthlyMovementColumn[] {
  return [
    {
      id: "month",
      label: stockTransferOrderText("stock-transfer-order.month"),
      kind: "text",
      value: (r) => r.monthName,
    },
    {
      id: "openingQty",
      label: stockTransferOrderText("stock-transfer-order.openingQty"),
      kind: "number",
      value: (r) => r.openingQty,
    },
    {
      id: "openingRate",
      label: stockTransferOrderText("stock-transfer-order.openingRate"),
      kind: "number",
      value: (r) => r.openingRate,
    },
    {
      id: "openingValue",
      label: stockTransferOrderText("stock-transfer-order.openingValue"),
      kind: "number",
      value: (r) => r.openingValue,
    },
    {
      id: "inwardQty",
      label: stockTransferOrderText("stock-transfer-order.stockInQty"),
      kind: "number",
      value: (r) => r.inwardQty,
    },
    {
      id: "inwardRate",
      label: stockTransferOrderText("stock-transfer-order.stockInRate"),
      kind: "number",
      value: (r) => r.inwardRate,
    },
    {
      id: "inwardValue",
      label: stockTransferOrderText("stock-transfer-order.stockInValue"),
      kind: "number",
      value: (r) => r.inwardValue,
    },
    ...outwardAndClosingColumns(),
  ];
}

function outwardAndClosingColumns(): MonthlyMovementColumn[] {
  return [
    {
      id: "outwardQty",
      label: stockTransferOrderText("stock-transfer-order.stockOutQty"),
      kind: "number",
      value: (r) => r.outwardQty,
    },
    {
      id: "outwardRate",
      label: stockTransferOrderText("stock-transfer-order.stockOutRate"),
      kind: "number",
      value: (r) => r.outwardRate,
    },
    {
      id: "outwardValue",
      label: stockTransferOrderText("stock-transfer-order.stockOutValue"),
      kind: "number",
      value: (r) => r.outwardValue,
    },
    {
      id: "closingQty",
      label: stockTransferOrderText("stock-transfer-order.closingQty"),
      kind: "number",
      value: (r) => r.closingQty,
    },
    {
      id: "closingRate",
      label: stockTransferOrderText("stock-transfer-order.closingRate"),
      kind: "number",
      value: (r) => r.closingRate,
    },
    {
      id: "closingValue",
      label: stockTransferOrderText("stock-transfer-order.closingValue"),
      kind: "number",
      value: (r) => r.closingValue,
    },
  ];
}
