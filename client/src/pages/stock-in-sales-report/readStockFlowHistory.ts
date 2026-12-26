import { readCompleteHistory } from "@/lib/readCompleteHistory";
import type { DetailResponse, PagedRows, StockAdjustmentRow } from "./StockInSalesReportDetailModelHelpers";
import type { StockInRow, StockOutRow } from "./StockInSalesReportDetailTypes";
import { stockInSalesReportText } from "@/i18n/catalog/stock-in-sales-report";

type Row =
  | { section: "stockIn"; row: StockInRow }
  | { section: "stockOut"; row: StockOutRow }
  | { section: "adjustments"; row: StockAdjustmentRow };
type Metadata = Omit<DetailResponse, "stockIn" | "stockOut" | "adjustments"> & {
  counts: Record<Row["section"], number>;
};

export async function readStockFlowHistory(
  url: string,
  companyId: number,
  signal?: AbortSignal
): Promise<DetailResponse> {
  const { items, metadata } = await readCompleteHistory<Row, Metadata>(
    url,
    companyId,
    (item) => {
      if (
        !item?.row ||
        !["stockIn", "stockOut", "adjustments"].includes(item.section) ||
        !Number.isSafeInteger(item.row.id)
      )
        throw new Error(stockInSalesReportText("stock-in-sales-report.invalidStockFlowRow"));
      return item.section + ":" + (item.section === "stockOut" ? item.row.sourceType + ":" : "") + item.row.id;
    },
    signal
  );
  if (!metadata || !metadata.counts)
    throw new Error(stockInSalesReportText("stock-in-sales-report.stockFlowSummaryMissing"));
  const { counts, ...report } = metadata;
  const make = <T>(rows: T[], total: number): PagedRows<T> => {
    if (rows.length !== total) throw new Error(stockInSalesReportText("stock-in-sales-report.stockFlowSectionCount"));
    return { rows, total, page: 1, limit: Math.max(1, total), totalPages: 1, truncated: false };
  };
  return {
    ...report,
    stockIn: make(
      items.flatMap((item) => (item.section === "stockIn" ? [item.row] : [])),
      counts.stockIn
    ),
    stockOut: make(
      items.flatMap((item) => (item.section === "stockOut" ? [item.row] : [])),
      counts.stockOut
    ),
    adjustments: make(
      items.flatMap((item) => (item.section === "adjustments" ? [item.row] : [])),
      counts.adjustments
    ),
  };
}
