import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { MarketRow } from "./itemMarketAnalysisParts";
import { itemMarketAnalysisText } from "@/i18n/catalog/item-market-analysis";

type MarketField = "item" | "code" | "group" | "company" | "imports" | "importedQty" | "soldQty" | "status";
const num = (value: number) => (Number.isFinite(value) ? String(value) : null);
const STATUS: Record<MarketRow["marketStatus"], string> = {
  get strong() {
    return itemMarketAnalysisText("item-market-analysis.strong");
  },
  get watch() {
    return itemMarketAnalysisText("item-market-analysis.watch");
  },
  get losing() {
    return itemMarketAnalysisText("item-market-analysis.losing");
  },
  get no_sales() {
    return itemMarketAnalysisText("item-market-analysis.noSales");
  },
};

/*
 * /item-market-analysis reads /api/reports/item-market-analysis (non-POS, Sales
 * Report page access), which returns every company-item row for the period,
 * search, group and authorized company filters. Rules run on those rows after
 * the profit-direction control and before the visible-row window, so the
 * summary, company summaries, grouped items and the export follow the same
 * rows, as they followed the toolbar before. Purchase value and cost, selling
 * price, revenue, profit and margin are not facets.
 */
export function itemMarketColumns(multiCompany: boolean) {
  const fields: readonly MarketField[] = multiCompany
    ? ["item", "code", "group", "company", "imports", "importedQty", "soldQty", "status"]
    : ["item", "code", "group", "imports", "importedQty", "soldQty", "status"];
  return defineLoadedTableColumns<MarketRow, MarketField>(
    fields,
    {
      item: itemMarketAnalysisText("item-market-analysis.item"),
      code: itemMarketAnalysisText("item-market-analysis.code"),
      group: itemMarketAnalysisText("item-market-analysis.group"),
      company: itemMarketAnalysisText("item-market-analysis.company"),
      imports: itemMarketAnalysisText("item-market-analysis.imports"),
      importedQty: itemMarketAnalysisText("item-market-analysis.importedQty"),
      soldQty: itemMarketAnalysisText("item-market-analysis.soldQty"),
      status: itemMarketAnalysisText("item-market-analysis.status"),
    },
    {
      item: "text",
      code: "text",
      group: "text",
      company: "text",
      imports: "number",
      importedQty: "number",
      soldQty: "number",
      status: "text",
    },
    {
      item: (row) => row.name.trim() || null,
      code: (row) => row.code.trim() || null,
      group: (row) => row.stockGroupName?.trim() || null,
      company: (row) => row.companyName.trim() || null,
      imports: (row) => num(row.importCount),
      importedQty: (row) => num(row.importedQty),
      soldQty: (row) => num(row.soldQty),
      status: (row) => STATUS[row.marketStatus] ?? null,
    }
  );
}
