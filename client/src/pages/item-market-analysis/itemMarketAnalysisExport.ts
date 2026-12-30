import { allReportSheets } from "@shared/universal-excel/sheetLayouts";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import { styleSpecializedWorkbook } from "@shared/universal-excel/specializedWorkbookStyle";
import {
  createItemMarketAnalysisWorkbook,
  type ExcelValue,
  type MarketStatus,
  type ItemMarketExportOptions,
} from "./createItemMarketAnalysisWorkbook";
import { itemMarketAnalysisText as text } from "@/i18n/catalog/item-market-analysis";
export type {
  GroupedMarketExportRow,
  SalePriceExportRow,
  ItemMarketExportOptions,
} from "./createItemMarketAnalysisWorkbook";

function purchaseAmount(value: number | null, currencies: string[]): ExcelValue {
  return currencies.length > 1 ? text("item-market-analysis.mixedCurrencies") : value;
}

function printableStatus(status: MarketStatus): string {
  return status === "no_sales"
    ? text("item-market-analysis.noSales")
    : status === "strong"
      ? text("item-market-analysis.strong")
      : status === "watch"
        ? text("item-market-analysis.watch")
        : text("item-market-analysis.losing");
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

const itemSummaryColumns = () => [
  { header: text("item-market-analysis.code"), key: "code", width: 18 },
  { header: text("item-market-analysis.item"), key: "name", width: 36 },
  { header: text("item-market-analysis.stockGroup"), key: "stockGroup", width: 24 },
  { header: text("item-market-analysis.companies2"), key: "companyCount", width: 13 },
  { header: text("item-market-analysis.companyNames"), key: "companyNames", width: 45 },
  { header: text("item-market-analysis.imports"), key: "importCount", width: 12 },
  { header: text("item-market-analysis.importedQty"), key: "importedQty", width: 15 },
  { header: text("item-market-analysis.purchaseCurrencies"), key: "currencies", width: 22 },
  { header: text("item-market-analysis.purchaseValue"), key: "purchaseValue", width: 18 },
  { header: text("item-market-analysis.averagePurchase"), key: "purchaseAverage", width: 19 },
  {
    header: text("item-market-analysis.purchaseOffloading"),
    key: "purchaseWithOffloading",
    width: 22,
  },
  {
    header: text("item-market-analysis.avgCostOffloading"),
    key: "averageWithOffloading",
    width: 22,
  },
  { header: text("item-market-analysis.soldQty"), key: "soldQty", width: 15 },
  { header: text("item-market-analysis.avgSellUsd"), key: "avgSell", width: 18 },
  { header: text("item-market-analysis.revenueUsd"), key: "revenue", width: 19 },
  { header: text("item-market-analysis.historicalCostUsd"), key: "historicalCost", width: 21 },
  { header: text("item-market-analysis.profitUsd"), key: "profit", width: 19 },
  { header: text("item-market-analysis.profitSoldUnit"), key: "profitPerUnit", width: 20 },
  { header: text("item-market-analysis.margin3"), key: "marginPct", width: 14 },
  { header: text("item-market-analysis.status"), key: "status", width: 14 },
  { header: text("item-market-analysis.topProfitCompany"), key: "topProfitCompany", width: 30 },
];

export async function exportItemMarketAnalysisExcel(options: ItemMarketExportOptions): Promise<void> {
  const workbookContext = await createItemMarketAnalysisWorkbook(options);
  const { writeFile, workbook, addDataSheet } = workbookContext;

  addDataSheet(
    "Item Summary",
    itemSummaryColumns(),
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
          ? text("item-market-analysis.none")
          : mostProfitable.length > 1 && Math.abs(mostProfitable[0].profit - mostProfitable[1].profit) < 0.005
            ? text("item-market-analysis.equal")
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
      { header: text("item-market-analysis.company"), key: "companyName", width: 30 },
      { header: text("item-market-analysis.companyCode"), key: "companyCode", width: 16 },
      { header: text("item-market-analysis.companyId"), key: "companyId", width: 13 },
      { header: text("item-market-analysis.itemCode"), key: "code", width: 18 },
      { header: text("item-market-analysis.itemName"), key: "name", width: 36 },
      { header: text("item-market-analysis.stockItemId"), key: "stockItemId", width: 16 },
      { header: text("item-market-analysis.stockGroup"), key: "stockGroup", width: 24 },
      { header: text("item-market-analysis.stockGroupId"), key: "stockGroupId", width: 16 },
      { header: text("item-market-analysis.imports"), key: "importCount", width: 13 },
      { header: text("item-market-analysis.importedQty"), key: "importedQty", width: 15 },
      { header: text("item-market-analysis.purchaseCurrencies"), key: "currencies", width: 21 },
      { header: text("item-market-analysis.purchaseValue"), key: "purchaseValue", width: 19 },
      { header: text("item-market-analysis.averagePurchase"), key: "purchaseAverage", width: 20 },
      {
        header: text("item-market-analysis.purchaseOffloading"),
        key: "purchaseWithOffloading",
        width: 22,
      },
      {
        header: text("item-market-analysis.avgCostOffloading"),
        key: "averageWithOffloading",
        width: 22,
      },
      { header: text("item-market-analysis.soldQty"), key: "soldQty", width: 15 },
      { header: text("item-market-analysis.avgSellUsd"), key: "avgSell", width: 18 },
      { header: text("item-market-analysis.revenueUsd"), key: "revenue", width: 18 },
      { header: text("item-market-analysis.historicalCostUsd"), key: "historicalCost", width: 22 },
      { header: text("item-market-analysis.profitUsd"), key: "profit", width: 20 },
      { header: text("item-market-analysis.profitSoldUnit"), key: "profitPerUnit", width: 21 },
      { header: text("item-market-analysis.margin3"), key: "marginPct", width: 14 },
      { header: text("item-market-analysis.status"), key: "status", width: 14 },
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
      { header: text("item-market-analysis.company"), key: "companyName", width: 36 },
      { header: text("item-market-analysis.companyCode"), key: "companyCode", width: 16 },
      { header: text("item-market-analysis.companyId"), key: "companyId", width: 14 },
      { header: text("item-market-analysis.items"), key: "itemCount", width: 14 },
      { header: text("item-market-analysis.importedQty"), key: "importedQty", width: 20 },
      { header: text("item-market-analysis.soldQty"), key: "soldQty", width: 17 },
      { header: text("item-market-analysis.revenueUsd"), key: "revenue", width: 22 },
      { header: text("item-market-analysis.profitUsd"), key: "profit", width: 22 },
      { header: text("item-market-analysis.margin3"), key: "marginPct", width: 15 },
    ],
    options.companySummaries
  );

  const byId = new Map(options.rows.map((row) => [row.companyId + ":" + row.stockItemId, row]));
  addDataSheet(
    "Sale Price Breakdown",
    [
      { header: text("item-market-analysis.company"), key: "companyName", width: 31 },
      { header: text("item-market-analysis.itemCode"), key: "code", width: 19 },
      { header: text("item-market-analysis.itemName"), key: "name", width: 38 },
      { header: text("item-market-analysis.stockItemId"), key: "stockItemId", width: 17 },
      { header: text("item-market-analysis.type"), key: "activityType", width: 15 },
      { header: text("item-market-analysis.soldPriceUsd"), key: "unitPrice", width: 20 },
      { header: text("item-market-analysis.qty"), key: "quantity", width: 17 },
      { header: text("item-market-analysis.revenueUsd"), key: "revenue", width: 20 },
      { header: text("item-market-analysis.profitUsd"), key: "profit", width: 20 },
      { header: text("item-market-analysis.transactions"), key: "transactionCount", width: 18 },
    ],
    options.salePriceRows.map((row) => {
      const item = byId.get(row.companyId + ":" + row.stockItemId);
      return {
        companyName: item?.companyName ?? "",
        code: item?.code ?? "",
        name: item?.name ?? "",
        stockItemId: row.stockItemId,
        activityType:
          row.activityType === "return" ? text("item-market-analysis.return") : text("item-market-analysis.sale"),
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
  const appearance = await optionalSpecializedExcelAppearance();
  styleSpecializedWorkbook(workbook, { appearance, sheets: allReportSheets(workbook) });
  await writeFile(workbook, filename);
}
