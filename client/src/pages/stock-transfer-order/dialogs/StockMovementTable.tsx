// One item's stock in one place, month by month: opening, in, out and closing.
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { TableHead, TableRow } from "@/components/ui/table";
import { activationProps } from "@/lib/keyboardActivation";
import { formatNumber } from "@/lib/format/numbers";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";
import type { MonthlyStockMovement, StockMovementTotals } from "../types";

type Stage = "opening" | "inward" | "outward" | "closing";

const STAGE_TONE: Record<Stage, string> = {
  opening: "text-muted-foreground",
  inward: "text-success-soft-foreground",
  outward: "text-destructive-soft-foreground",
  closing: "text-foreground",
};

const wasActive = (month: MonthlyStockMovement) =>
  month.inwardQty > 0 || month.outwardQty > 0 || month.openingQty !== 0 || month.closingQty !== 0;

type StageHeading = { stage: Stage; label: string };

function useStageColumns(
  grandTotal: StockMovementTotals | undefined,
  formatAmount: (amount: number) => string,
  onOpenDetail: (month: MonthlyStockMovement, direction: "in" | "out") => void
) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const measures = {
    qty: { label: t("stock-transfer-order.qty"), format: (value: number) => formatNumber(value, { zero: "—" }) },
    rate: {
      label: t("stock-transfer-order.rate"),
      format: (value: number) => formatNumber(value, { minimumFractionDigits: 2, zero: "—" }),
    },
    value: {
      label: t("stock-transfer-order.value"),
      format: (value: number) => (value === 0 ? "—" : formatAmount(value)),
    },
  };

  /** Quantity, rate and value of one stage. The quantities in and out open the entries behind them. */
  return ({ stage, label }: StageHeading): DataTableColumn<MonthlyStockMovement>[] => {
    const direction = stage === "inward" ? "in" : stage === "outward" ? "out" : null;
    return (["Qty", "Rate", "Value"] as const).map((suffix, position) => {
      const { label: header, format } = measures[(["qty", "rate", "value"] as const)[position]];
      const field = `${stage}${suffix}` as const;
      const opens = direction && suffix === "Qty" ? direction : null;
      const total = grandTotal?.[field];
      return {
        id: field,
        header,
        label: [label, header].join(" · "),
        numeric: true,
        headerClassName: stage === "closing" ? "text-primary" : STAGE_TONE[stage],
        className: (month) =>
          cn(
            "text-sm",
            STAGE_TONE[stage],
            opens && "font-medium",
            stage === "closing" && (suffix === "Qty" ? "font-semibold" : "font-medium"),
            opens && month[field] > 0 && "cursor-pointer underline underline-offset-2 decoration-dotted"
          ),
        cellProps: (month) =>
          opens && month[field] > 0
            ? {
                ...activationProps<HTMLTableCellElement>(() => onOpenDetail(month, opens), { role: null }),
                title: t("stock-transfer-order.clickToSeeIndividual"),
              }
            : {},
        cell: (month) => format(month[field]),
        footer: total === undefined ? undefined : format(total),
        footerClassName: cn("text-sm font-bold", STAGE_TONE[stage]),
      };
    });
  };
}

export function StockMovementTable({
  rows,
  grandTotal,
  formatAmount,
  onOpenDetail,
}: {
  rows: readonly MonthlyStockMovement[];
  grandTotal: StockMovementTotals | undefined;
  formatAmount: (amount: number) => string;
  onOpenDetail: (month: MonthlyStockMovement, direction: "in" | "out") => void;
}) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const stageColumns = useStageColumns(grandTotal, formatAmount, onOpenDetail);
  const stages: StageHeading[] = [
    { stage: "opening", label: t("stock-transfer-order.opening") },
    { stage: "inward", label: t("stock-transfer-order.stockIn") },
    { stage: "outward", label: t("stock-transfer-order.stockOut") },
    { stage: "closing", label: t("stock-transfer-order.closing") },
  ];
  return (
    <DataTable
      columns={[
        {
          id: "month",
          header: t("stock-transfer-order.month"),
          headerClassName: "w-28",
          className: "text-sm font-medium",
          cell: (month) => month.monthName,
          footer: grandTotal && t("stock-transfer-order.total"),
          footerClassName: "text-sm font-bold",
        },
        ...stages.flatMap(stageColumns),
      ]}
      rows={rows}
      rowKey={(month) => month.month}
      rowProps={(month) => ({ className: wasActive(month) ? undefined : "text-muted-foreground/50" })}
      headerRows={
        <TableRow>
          <TableHead />
          {stages.map(({ stage, label }) => (
            <TableHead
              key={stage}
              colSpan={3}
              className={cn("text-center", stage === "closing" ? "text-primary" : STAGE_TONE[stage])}
            >
              {label}
            </TableHead>
          ))}
        </TableRow>
      }
      emptyMessage={t("stock-transfer-order.noMatchingMonths")}
      footerWhenEmpty
      stickyFooter
      className="md:min-w-[700px]"
      wrapperClassName="flex-1 min-h-0 max-h-none overflow-auto"
      cardsClassName="flex-1 min-h-0 overflow-auto [&_dl]:grid-cols-3"
    />
  );
}
