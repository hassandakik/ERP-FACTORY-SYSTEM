import { createHash } from "node:crypto";
import { pool } from "../../db";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { getStockInSalesDetail } from "./stockInSalesDetailService";
import { getStockInSalesOutboundBreakdown } from "./stockInSalesOutboundBreakdown";

export const OFFLINE_SALES_DETAIL_BASIS = "offline-sales-detail-pages-v1";
const MAX_ROWS_PER_SIDE = 1_000;
const MAX_PAGE_PAIRS = 100;

type Scope = {
  companyId: number;
  startDate: string;
  endDate: string;
  locationIds: number[];
  stockGroupIds: number[];
  search?: string;
  pageSize: 25 | 50 | 100;
};

const pages = <T>(rows: T[], total: number, pageSize: number) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return Array.from({ length: totalPages }, (_, index) => ({
    page: index + 1,
    limit: pageSize,
    total,
    totalPages,
    truncated: false,
    rows: rows.slice(index * pageSize, (index + 1) * pageSize),
  }));
};

/** Complete stock-in and sales rows, totals and adjustments from one database
 * snapshot. The client materializes exact normal page-pair variants from this
 * response and publishes the whole generation atomically. */
export async function readOfflineSalesDetailPages(scope: Scope) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const value = await runWithPinnedDbClient(client, async () => {
      const filters = {
        companyId: scope.companyId,
        startDate: scope.startDate,
        endDate: scope.endDate,
        locationIds: scope.locationIds,
        stockGroupIds: scope.stockGroupIds,
        search: scope.search,
      };
      // A pinned PostgreSQL client must be consumed sequentially. This also
      // makes the transaction boundary explicit for future pg versions.
      const detail = await getStockInSalesDetail({ ...filters, stockInPage: 1, stockOutPage: 1, limit: 100, exportAll: true });
      const outbound = await getStockInSalesOutboundBreakdown({ ...filters, grouping: "daily", profitFilter: "all" });
      if (detail.stockIn.truncated || detail.stockOut.truncated || detail.adjustments.truncated)
        throw new Error("OFFLINE_SALES_DETAIL_SOURCE_TRUNCATED");
      if (
        detail.stockIn.total > MAX_ROWS_PER_SIDE ||
        detail.stockOut.total > MAX_ROWS_PER_SIDE ||
        detail.adjustments.total > MAX_ROWS_PER_SIDE
      ) throw new Error("OFFLINE_SALES_DETAIL_SCOPE_TOO_LARGE");
      const stockInPages = pages(detail.stockIn.rows, detail.stockIn.total, scope.pageSize);
      const stockOutPages = pages(detail.stockOut.rows, detail.stockOut.total, scope.pageSize);
      if (stockInPages.length * stockOutPages.length > MAX_PAGE_PAIRS)
        throw new Error("OFFLINE_SALES_DETAIL_PAGE_MATRIX_TOO_LARGE");
      const costProfit = Number((detail.summary.totalSales - detail.summary.costOfSales).toFixed(2));
      const avgProfitPerBale = outbound.summary.netSalesQty === 0
        ? 0
        : Number((costProfit / outbound.summary.netSalesQty).toFixed(6));
      const capturedAt = new Date().toISOString();
      const normalizedScope = {
        startDate: scope.startDate,
        endDate: scope.endDate,
        locationIds: [...scope.locationIds].sort((a, b) => a - b),
        stockGroupIds: [...scope.stockGroupIds].sort((a, b) => a - b),
        search: scope.search ?? "",
        pageSize: scope.pageSize,
      };
      const revision = createHash("sha256").update(JSON.stringify({ companyId: scope.companyId, capturedAt, normalizedScope, stockInPages, stockOutPages })).digest("hex");
      return {
        basisVersion: OFFLINE_SALES_DETAIL_BASIS,
        companyId: scope.companyId,
        capturedAt,
        revision,
        complete: true as const,
        scope: normalizedScope,
        base: {
          generatedAt: detail.generatedAt,
          period: detail.period,
          filters: detail.filters,
          summary: { ...detail.summary, ...outbound.summary, costProfit, avgProfitPerBale },
          adjustments: detail.adjustments,
        },
        stockInPages,
        stockOutPages,
      };
    });
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
