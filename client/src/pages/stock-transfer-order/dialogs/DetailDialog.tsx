import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "@/pages/stock-ledger/stockReportColumnMenus";
import { permittedStockHistoryFilterColumns } from "../../stocktransferorder/stockHistoryFilterScope";
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  Location,
  StockItemData,
  StockMovementDetailData,
  StockMovementTransaction,
} from "../../stocktransferorder/types";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, StockTransferOrderMessage } from "@/i18n/catalog/stock-transfer-order";

type DetailDialogProps = {
  detailData: unknown;
  detailDirection: "in" | "out";
  detailLoading: boolean;
  detailMonthName: string;
  detailOpen: boolean;
  detailYear: number;
  formatAmount: (amount: number) => string;
  historyItem: StockItemData | null;
  historyLocation: Location | null;
  setDetailOpen: Dispatch<SetStateAction<boolean>>;
};

export function DetailDialog(props: DetailDialogProps) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const typedDetailData = props.detailData as StockMovementDetailData | undefined;
  const rows =
    props.detailDirection === "in" ? (typedDetailData?.inTransactions ?? []) : (typedDetailData?.outTransactions ?? []);

  const typeBadgeClass = buildTypeBadgeClass();

  const { displayRate, displayValue } = movementDisplay(props.detailDirection);
  const totalQty = rows.reduce((sum, row) => sum + (row.qty || 0), 0);
  const totalValue = rows.reduce((sum, row) => sum + displayValue(row), 0);
  const avgRate = totalQty > 0 ? totalValue / totalQty : 0;
  const showReference = props.detailDirection === "in";
  const columns: StockReportColumn<StockMovementTransaction>[] = [
    { id: "type", label: t("stock-transfer-order.type"), kind: "text", value: (r) => r.type },
    { id: "date", label: t("stock-transfer-order.date"), kind: "date", value: (r) => r.date?.slice(0, 10) || null },
    ...(showReference
      ? [
          {
            id: "reference",
            label: t("stock-transfer-order.reference"),
            kind: "text" as const,
            value: (r: StockMovementTransaction) => r.reference,
          },
        ]
      : []),
    { id: "qty", label: t("stock-transfer-order.qty"), kind: "number", value: (r) => r.qty },
    { id: "rate", label: t("stock-transfer-order.rate"), kind: "number", value: displayRate },
    { id: "value", label: t("stock-transfer-order.value"), kind: "number", value: displayValue },
  ];
  const allowedColumns = permittedStockHistoryFilterColumns(columns, typedDetailData?.costVisible, ["rate", "value"]);
  const menus = useStockReportColumnMenus(
    rows,
    allowedColumns,
    JSON.stringify([
      props.historyItem?.id,
      props.historyLocation?.id,
      props.detailYear,
      props.detailMonthName,
      props.detailDirection,
      props.detailOpen,
    ]),
    "transfer-movement-detail"
  );

  const renderMobileCardsTable = () =>
    !rows.length ? (
      <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
        {t("stock-transfer-order.noTransactionsFoundFor")}
      </div>
    ) : (
      <MobileCardsTable className="w-full text-sm border-collapse">
        <DetailTableHead showReference={showReference} />
        <tbody>
          {menus.filteredRows.length === 0 && (
            <tr>
              <td colSpan={showReference ? 6 : 5} className="py-6 text-center text-muted-foreground">
                {t("stock-transfer-order.noMatchingTransactions")}
              </td>
            </tr>
          )}
          {menus.filteredRows.map((transaction, index) => (
            <tr key={index} className="border-b hover:bg-muted/30 transition-colors">
              <td className="px-3 py-2">
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${typeBadgeClass(transaction.type)}`}
                >
                  {transaction.type}
                </span>
              </td>
              <td className="px-3 py-2 text-muted-foreground">{transaction.date}</td>
              {showReference && (
                <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{transaction.reference}</td>
              )}
              <td className="text-end px-3 py-2 tabular-nums font-medium">
                {formatNumber(transaction.qty || 0, { maximumFractionDigits: 2 })}
              </td>
              <td className="text-end px-3 py-2 tabular-nums text-muted-foreground">
                {formatNumber(displayRate(transaction), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </td>
              <td className="text-end px-3 py-2 tabular-nums">{props.formatAmount(displayValue(transaction))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 bg-muted border-t-2 font-semibold">
          <tr>
            <td colSpan={showReference ? 3 : 2} className="px-3 py-2 text-xs text-muted-foreground">
              {tNode("stock-transfer-order.transactionsAvgRate", {
                count: rows.length,
                avgRate: formatNumber(avgRate, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
              })}
            </td>
            <td className="text-end px-3 py-2 tabular-nums">{formatNumber(totalQty, { maximumFractionDigits: 2 })}</td>
            <td />
            <td className="text-end px-3 py-2 tabular-nums">{props.formatAmount(totalValue)}</td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    );
  return (
    <Dialog open={props.detailOpen} onOpenChange={props.setDetailOpen}>
      <DialogContent className="max-w-2xl flex flex-col" style={{ maxHeight: "75vh" }}>
        <DialogHeader className="shrink-0">
          {renderDialogTitle(props.detailDirection, props.detailMonthName, props.detailYear)}
          <DialogDescription>
            {props.historyItem?.name} · {props.historyLocation?.name}
          </DialogDescription>
        </DialogHeader>
        {!props.detailLoading && typedDetailData && <StockReportColumnControls menus={menus} allSurfaces />}
        <div className="flex-1 overflow-auto min-h-0 border rounded-md">
          {props.detailLoading ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3].map((value) => (
                <Skeleton key={value} className="h-8 w-full" />
              ))}
            </div>
          ) : (
            renderMobileCardsTable()
          )}
        </div>

        <DialogFooter className="shrink-0 pt-2">
          <Button variant="outline" onClick={() => props.setDetailOpen(false)}>
            {t("stock-transfer-order.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function buildTypeBadgeClass() {
  return (type: string) => {
    if (type === "Sale") return "bg-destructive-soft text-destructive-soft-foreground";
    if (type.startsWith("Transfer In")) return "bg-success-soft text-success-soft-foreground";
    if (type.startsWith("Transfer Out")) return "bg-warning-soft text-warning-soft-foreground";
    if (type.startsWith("Adjustment")) return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300";
    if (type === "Credit Note") return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300";
    return "bg-muted text-muted-foreground";
  };
}

function renderDialogTitle(detailDirection: string, detailMonthName: string, detailYear: number) {
  return (
    <DialogTitle className="flex items-center gap-2">
      {detailDirection === "in" ? (
        <span className="text-success-soft-foreground">
          <StockTransferOrderMessage k="stock-transfer-order.stockIn" />
        </span>
      ) : (
        <span className="text-destructive-soft-foreground">
          <StockTransferOrderMessage k="stock-transfer-order.stockOut" />
        </span>
      )}
      <span className="text-muted-foreground font-normal">—</span>
      <span>
        {detailMonthName} {detailYear}
      </span>
    </DialogTitle>
  );
}
function movementDisplay(direction: DetailDialogProps["detailDirection"]) {
  const displayRate = (transaction: StockMovementTransaction) => {
    if (direction === "out" && transaction.type === "Sale") {
      return transaction.sellingRate ?? transaction.rate ?? 0;
    }
    return transaction.rate || 0;
  };

  const displayValue = (transaction: StockMovementTransaction) => {
    if (direction === "out" && transaction.type === "Sale") {
      return transaction.sellingValue ?? transaction.value ?? 0;
    }
    return transaction.value || 0;
  };

  return { displayRate, displayValue };
}

function DetailTableHead({ showReference }: { showReference: boolean }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <thead className="sticky top-0 z-10 bg-muted border-b">
      <tr>
        <th className="text-start px-3 py-2 font-medium">{t("stock-transfer-order.type")}</th>
        <th className="text-start px-3 py-2 font-medium">{t("stock-transfer-order.date")}</th>
        {showReference && <th className="text-start px-3 py-2 font-medium">{t("stock-transfer-order.reference")}</th>}
        <th className="text-end px-3 py-2 font-medium">{t("stock-transfer-order.qty")}</th>
        <th className="text-end px-3 py-2 font-medium">{t("stock-transfer-order.rate")}</th>
        <th className="text-end px-3 py-2 font-medium">{t("stock-transfer-order.value")}</th>
      </tr>
    </thead>
  );
}
