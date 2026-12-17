import { z } from "zod";
import { getStockInSalesDetail } from "../../services/reports/stockInSalesDetailService";
import { getStockInSalesOutboundBreakdown } from "../../services/reports/stockInSalesOutboundBreakdown";

export function loadRead(
  companyId: number,
  parsed: z.ZodSafeParseSuccess<{
    startDate: string;
    endDate: string;
    locationIds: number[];
    stockGroupIds: number[];
    stockInPage: number;
    stockOutPage: number;
    limit: number;
    exportAll: boolean;
    search?: string | undefined;
  }>,
  locationIds: number[],
  complete: boolean
) {
  const detailFilters = {
    companyId,
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
    locationIds,
    stockGroupIds: parsed.data.stockGroupIds,
    search: parsed.data.search || undefined,
  };
  const read = async () => {
    const [result, outboundBreakdown] = await Promise.all([
      getStockInSalesDetail({
        ...detailFilters,
        stockInPage: parsed.data.stockInPage,
        stockOutPage: parsed.data.stockOutPage,
        limit: parsed.data.limit,
        exportAll: parsed.data.exportAll,
        completeHistory: complete,
      }),
      getStockInSalesOutboundBreakdown({
        ...detailFilters,
        grouping: "daily",
        profitFilter: "all",
      }),
    ]);
    const costProfit = Number((result.summary.totalSales - result.summary.costOfSales).toFixed(2));
    const avgProfitPerBale =
      outboundBreakdown.summary.netSalesQty === 0
        ? 0
        : Number((costProfit / outboundBreakdown.summary.netSalesQty).toFixed(6));
    const enrichedResult = {
      ...result,
      summary: {
        ...result.summary,
        ...outboundBreakdown.summary,
        costProfit,
        avgProfitPerBale,
      },
    };
    return enrichedResult;
  };
  return { detailFilters, read };
}
