import { styleSpecializedWorkbook } from "@shared/universal-excel/specializedWorkbookStyle";
import {
  createItemMarketAnalysisWorkbook,
  type ExcelValue,
  type MarketStatus,
  type ItemMarketExportOptions,
} from "./createItemMarketAnalysisWorkbook";
export type {
  GroupedMarketExportRow,
  SalePriceExportRow,
  ItemMarketExportOptions,
} from "./createItemMarketAnalysisWorkbook";

function purchaseAmount(value: number | null, currencies: string[]): ExcelValue {
  return currencies.length > 1 ? "Mixed currencies" : value;
}

function printableStatus(status: MarketStatus): string {
  return status === "no_sales" ? "No sales" : status === "strong" ? "Strong" : status === "watch" ? "Watch" : "Losing";
}

/** Export the complete filtered data returned by the report; never use the UI's 250-row page slice. */
function safeFilePart(value: string): string {
  return (
    value
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 36) || "all"
  );
}

export async function exportItemMarketAnalysisExcel(options: ItemMarketExportOptions): Promise<void> {
  const workbookContext = await createItemMarketAnalysisWorkbook(options);
  const { writeFile, workbook, addDataSheet } = workbookContext;

  addDataSheet(
    "Item Summary",
    [
      { header: "Code", key: "code", width: 18 },
      { header: "Item", key: "name", width: 36 },
      { header: "Stock Group", key: "stockGroup", width: 24 },
      { header: "Companies", key: "companyCount", width: 13 },
      { header: "Company Names", key: "companyNames", width: 45 },
      { header: "Imports", key: "importCount", width: 12 },
      { header: "Imported Qty", key: "importedQty", width: 15 },
      { header: "Purchase Currencies", key: "currencies", width: 22 },
      { header: "Purchase Value", key: "purchaseValue", width: 18 },
      { header: "Average Purchase", key: "purchaseAverage", width: 19 },
      { header: "Purchase + Offloading", key: "purchaseWithOffloading", width: 22 },
      { header: "Avg Cost + Offloading", key: "averageWithOffloading", width: 22 },
      { header: "Sold Qty", key: "soldQty", width: 15 },
      { header: "Avg Sell (USD)", key: "avgSell", width: 18 },
      { header: "Revenue (USD)", key: "revenue", width: 19 },
      { header: "Historical Cost (USD)", key: "historicalCost", width: 21 },
      { header: "Profit (USD)", key: "profit", width: 19 },
      { header: "Profit / Sold Unit", key: "profitPerUnit", width: 20 },
      { header: "Margin %", key: "marginPct", width: 14 },
      { header: "Status", key: "status", width: 14 },
      { header: "Top Profit Company", key: "topProfitCompany", width: 30 },
    ],
    options.groups.map((group) => {
      // Multiple stock IDs can share a normalized code inside a company.
      // Match the on-screen comparison: aggregate by company before ranking.
      const byCompany = new Map<number, { name: string; revenue: number; profit: number }>();
      for (const row of group.companyRows) {
        const total = byCompany.get(row.companyId) ?? { name: row.companyName, revenue: 0, profit: 0 };
        total.revenue += row.revenue;
        total.profit += row.profit;
        byCompany.set(row.companyId, total);
      }
      const mostProfitable = [...byCompany.values()]
        .filter((company) => company.revenue > 0 && company.profit > 0)
        .sort((a, b) => b.profit - a.profit);
      const winner =
        mostProfitable.length === 0
          ? "None"
          : mostProfitable.length > 1 && Math.abs(mostProfitable[0].profit - mostProfitable[1].profit) < 0.005
            ? "Equal"
            : mostProfitable[0].name;
      return {
        code: group.code,
        name: group.name,
        stockGroup: group.stockGroupName || "",
        companyCount: group.companyRows.length,
        companyNames: group.companyRows.map((row) => row.companyName).join(", "),
        importCount: group.importCount,
        importedQty: group.importedQty,
        currencies: group.purchaseCurrencies.join(", "),
        purchaseValue: purchaseAmount(group.purchaseValue, group.purchaseCurrencies),
        purchaseAverage: purchaseAmount(group.weightedPurchaseCost, group.purchaseCurrencies),
        purchaseWithOffloading: purchaseAmount(group.purchaseValueWithOffloading, group.purchaseCurrencies),
        averageWithOffloading: purchaseAmount(group.weightedPurchaseCostWithOffloading, group.purchaseCurrencies),
        soldQty: group.soldQty,
        avgSell: group.avgSellingPrice,
        revenue: group.revenue,
        historicalCost: group.historicalCost,
        profit: group.profit,
        profitPerUnit: group.profitPerUnit,
        marginPct: group.marginPct,
        status: printableStatus(group.marketStatus),
        topProfitCompany: winner,
      };
    })
  );

  addDataSheet(
    "Company Item Details",
    [
      { header: "Company", key: "companyName", width: 30 },
      { header: "Company Code", key: "companyCode", width: 16 },
      { header: "Company ID", key: "companyId", width: 13 },
      { header: "Item Code", key: "code", width: 18 },
      { header: "Item Name", key: "name", width: 36 },
      { header: "Stock Item ID", key: "stockItemId", width: 16 },
      { header: "Stock Group", key: "stockGroup", width: 24 },
      { header: "Stock Group ID", key: "stockGroupId", width: 16 },
      { header: "Imports", key: "importCount", width: 13 },
      { header: "Imported Qty", key: "importedQty", width: 15 },
      { header: "Purchase Currencies", key: "currencies", width: 21 },
      { header: "Purchase Value", key: "purchaseValue", width: 19 },
      { header: "Average Purchase", key: "purchaseAverage", width: 20 },
      { header: "Purchase + Offloading", key: "purchaseWithOffloading", width: 22 },
      { header: "Avg Cost + Offloading", key: "averageWithOffloading", width: 22 },
      { header: "Sold Qty", key: "soldQty", width: 15 },
      { header: "Avg Sell (USD)", key: "avgSell", width: 18 },
      { header: "Revenue (USD)", key: "revenue", width: 18 },
      { header: "Historical Cost (USD)", key: "historicalCost", width: 22 },
      { header: "Profit (USD)", key: "profit", width: 20 },
      { header: "Profit / Sold Unit", key: "profitPerUnit", width: 21 },
      { header: "Margin %", key: "marginPct", width: 14 },
      { header: "Status", key: "status", width: 14 },
    ],
    options.rows.map((row) => ({
      companyName: row.companyName,
      companyCode: row.companyCode,
      companyId: row.companyId,
      code: row.code,
      name: row.name,
      stockItemId: row.stockItemId,
      stockGroup: row.stockGroupName || "",
      stockGroupId: row.stockGroupId,
      importCount: row.importCount,
      importedQty: row.importedQty,
      currencies: row.purchaseCurrencies.join(", "),
      purchaseValue: purchaseAmount(row.purchaseValue, row.purchaseCurrencies),
      purchaseAverage: purchaseAmount(row.weightedPurchaseCost, row.purchaseCurrencies),
      purchaseWithOffloading: purchaseAmount(row.purchaseValueWithOffloading, row.purchaseCurrencies),
      averageWithOffloading: purchaseAmount(row.weightedPurchaseCostWithOffloading, row.purchaseCurrencies),
      soldQty: row.soldQty,
      avgSell: row.avgSellingPrice,
      revenue: row.revenue,
      historicalCost: row.historicalCost,
      profit: row.profit,
      profitPerUnit: row.profitPerUnit,
      marginPct: row.marginPct,
      status: printableStatus(row.marketStatus),
    }))
  );

  addDataSheet(
    "Company Totals",
    [
      { header: "Company", key: "companyName", width: 36 },
      { header: "Company Code", key: "companyCode", width: 16 },
      { header: "Company ID", key: "companyId", width: 14 },
      { header: "Items", key: "itemCount", width: 14 },
      { header: "Imported Qty", key: "importedQty", width: 20 },
      { header: "Sold Qty", key: "soldQty", width: 17 },
      { header: "Revenue (USD)", key: "revenue", width: 22 },
      { header: "Profit (USD)", key: "profit", width: 22 },
      { header: "Margin %", key: "marginPct", width: 15 },
    ],
    options.companySummaries
  );

  const byId = new Map(options.rows.map((row) => [row.companyId + ":" + row.stockItemId, row]));
  addDataSheet(
    "Sale Price Breakdown",
    [
      { header: "Company", key: "companyName", width: 31 },
      { header: "Item Code", key: "code", width: 19 },
      { header: "Item Name", key: "name", width: 38 },
      { header: "Stock Item ID", key: "stockItemId", width: 17 },
      { header: "Type", key: "activityType", width: 15 },
      { header: "Sold Price (USD)", key: "unitPrice", width: 20 },
      { header: "Qty", key: "quantity", width: 17 },
      { header: "Revenue (USD)", key: "revenue", width: 20 },
      { header: "Profit (USD)", key: "profit", width: 20 },
      { header: "Transactions", key: "transactionCount", width: 18 },
    ],
    options.salePriceRows.map((row) => {
      const item = byId.get(row.companyId + ":" + row.stockItemId);
      return {
        companyName: item?.companyName ?? "",
        code: item?.code ?? "",
        name: item?.name ?? "",
        stockItemId: row.stockItemId,
        activityType: row.activityType === "return" ? "Return" : "Sale",
        unitPrice: row.unitPrice,
        quantity: row.quantity,
        revenue: row.revenue,
        profit: row.profit,
        transactionCount: row.transactionCount,
      };
    })
  );

  const filename =
    "item_market_analysis_" +
    safeFilePart(
      options.companyNames.length === 1 ? options.companyNames[0] : options.companyNames.length + "_companies"
    ) +
    "_" +
    (options.startDate || "all") +
    "_to_" +
    (options.endDate || "all") +
    ".xlsx";
  styleSpecializedWorkbook(workbook, {
    sheets: workbook.worksheets.map((ws) => ({ name: ws.name, purpose: "report" as const })),
  });
  await writeFile(workbook, filename);
}
