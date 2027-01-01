import type { ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { DataTableColumn } from "@/components/ui/data-table";
import { salesReportText } from "@/i18n/catalog/sales-report";
import { cn } from "@/lib/utils";
import { profitColor } from "../utils";
import type { SalesReportBySaleViewProps } from "./SalesReportBySaleViewTypes";

type FigureId = Parameters<SalesReportBySaleViewProps["col"]>[0];

/** What one line shows in the quantity, price and profit columns; a missing one stays empty. */
export type SaleFigures = Partial<Record<FigureId, { text: string; className?: string }>>;

/** A line of the detail tables: a group that opens and closes, or a sale underneath it. */
export interface SaleFigureRow {
  figures: SaleFigures;
  /** The vertical padding of the line's cells, by depth. */
  padding: string;
}

/** Profits show without a sign; the colour says gain or loss. */
export function profitFigure(text: string, profit: number) {
  return { text, className: profitColor(profit) };
}

const MUTED = "text-muted-foreground";

interface GroupTotals {
  totalQty: number;
  totalSales: number;
  totalCost: number;
  totalConfiguredCost: number;
  costProfit: number;
  configuredProfit: number;
}

/** The averages and totals of an item, one of its locations, or the whole report. */
export function groupFigures(
  totals: GroupTotals,
  quantity: string,
  formatAmount: SalesReportBySaleViewProps["formatAmount"]
): SaleFigures {
  const perBale = (amount: number) => (totals.totalQty > 0 ? formatAmount(amount / totals.totalQty) : "—");
  return {
    qty: { text: quantity },
    costPrice: { text: perBale(totals.totalCost), className: MUTED },
    pricePerBale: { text: perBale(totals.totalSales) },
    costProfitBale: profitFigure(perBale(Math.abs(totals.costProfit)), totals.costProfit),
    hassanPrice: { text: perBale(totals.totalConfiguredCost), className: MUTED },
    hassanProfitBale: profitFigure(perBale(Math.abs(totals.configuredProfit)), totals.configuredProfit),
    hassanProfitTotal: profitFigure(formatAmount(Math.abs(totals.configuredProfit)), totals.configuredProfit),
    costProfitTotal: profitFigure(formatAmount(Math.abs(totals.costProfit)), totals.costProfit),
  };
}

/** The quantity, price and profit columns, without the ones the viewer may not see. */
export function saleFigureColumns<Row extends SaleFigureRow>(
  col: SalesReportBySaleViewProps["col"],
  totals: SaleFigures,
  labels: { qty: ReactNode; costPrice: ReactNode; partner: { partner: string } }
): DataTableColumn<Row>[] {
  const headings: [FigureId, ReactNode][] = [
    ["qty", labels.qty],
    ["costPrice", labels.costPrice],
    ["pricePerBale", salesReportText("sales-report.priceBale")],
    ["costProfitBale", salesReportText("sales-report.costProfitBale")],
    ["hassanPrice", salesReportText("sales-report.hassanSPrice", labels.partner)],
    ["hassanProfitBale", salesReportText("sales-report.hassanSProfitBale", labels.partner)],
    ["hassanProfitTotal", salesReportText("sales-report.hassanSProfit", labels.partner)],
    ["costProfitTotal", salesReportText("sales-report.costProfit")],
  ];
  return headings
    .filter(([id]) => col(id))
    .map(([id, header]) => ({
      id,
      header,
      align: "end",
      className: (row) => cn("font-mono", row.padding, row.figures[id]?.className),
      cell: (row) => row.figures[id]?.text ?? "",
      footer: totals[id]?.text,
      footerClassName: cn("font-mono", totals[id]?.className),
    }));
}

/** The narrow column of chevrons, named for screen readers. A sale's own line has none. */
export function expandColumn<Row extends SaleFigureRow>(look: {
  isOpen: (row: Row) => boolean | undefined;
  className?: (row: Row) => string;
  iconClassName?: (row: Row) => string;
}): DataTableColumn<Row> {
  return {
    id: "expand",
    header: "",
    label: salesReportText("sales-report.details"),
    headerClassName: "w-6",
    phone: "hidden",
    className: (row) => cn("w-6", row.padding, look.className?.(row)),
    cell: (row) => {
      const open = look.isOpen(row);
      if (open === undefined) return "";
      const size = look.iconClassName?.(row) ?? "h-4 w-4";
      return open ? (
        <ChevronDown className={cn(size, MUTED)} />
      ) : (
        <ChevronRight className={cn(size, MUTED, "rtl:-scale-x-100")} />
      );
    },
  };
}
