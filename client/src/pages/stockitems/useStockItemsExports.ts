// The Stock Items workbook exports: every matching item (with prices, costs and aliases when
// rates may be shown) and each item's last sales.
import { formatDate } from "@/lib/format";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { formatNumber } from "@/lib/format/numbers";
import { fetchStockItemExportExtras, fetchStockItemsLastSales } from "@/lib/api/stockItemsReads";
import { loadStockItemsForExport } from "./stockItemsExport";
import {
  resolveStockCostCurrencies,
  formatStockPriceColumns,
  indexStockExportMetadata,
  stockCostFields,
} from "./stockExportCurrency";
import type { StockItemLookups, StockItemsExports, StockItemsFilterState } from "./stockItemsFeatureTypes";
import { stockItemsText } from "@/i18n/catalog/stock-items";

type Toast = ReturnType<typeof useToast>["toast"];

type LastSaleRow = {
  stockItemId: number;
  itemCode: string;
  itemName: string;
  voucherNumber: string;
  voucherDate: string;
  locationName: string;
  quantity: string;
  rate: string;
  amount: string;
  rn: number;
};

interface StockItemsExportInput {
  companyName: string | undefined;
  filters: Pick<
    StockItemsFilterState,
    "debouncedSearch" | "headerFilterQuery" | "selectedGroupFilter" | "selectedGradeFilter" | "selectedCategoryFilter"
  >;
  lookups: StockItemLookups;
  /** Rates are exported only once page access has loaded and does not hide them. */
  allowStockRates: boolean;
}

/** Sales rows grouped by item with a blank row between items. */
function salesHistoryRows(rows: LastSaleRow[]) {
  const data: Record<string, string>[] = [];
  let lastItemId: number | null = null;
  for (const row of rows) {
    if (lastItemId !== null && row.stockItemId !== lastItemId) data.push({});
    lastItemId = row.stockItemId;
    data.push({
      "Item Code": row.itemCode,
      "Item Name": row.itemName,
      "Sale #": String(row.rn),
      "Voucher No.": row.voucherNumber || "",
      Date: row.voucherDate ? formatDate(row.voucherDate) : "",
      Location: row.locationName || "",
      Qty: row.quantity ? formatNumber(parseFloat(row.quantity), { maximumFractionDigits: 2 }) : "",
      Rate: row.rate ? formatNumber(parseFloat(row.rate), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "",
      Amount: row.amount
        ? formatNumber(parseFloat(row.amount), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : "",
    });
  }
  return data;
}

async function exportSalesHistory(toast: Toast, companyName: string | undefined) {
  if (!navigator.onLine) {
    toast({
      title: stockItemsText("stock-items.notAvailableOffline"),
      description: stockItemsText("stock-items.exportsRequireAConnection"),
      variant: "destructive",
    });
    return;
  }
  try {
    const rows = await fetchStockItemsLastSales<LastSaleRow>();
    if (rows.length === 0) {
      toast({
        title: stockItemsText("stock-items.noSalesData"),
        description: stockItemsText("stock-items.noSalesHistoryFound"),
      });
      return;
    }
    const data = salesHistoryRows(rows);
    const { columnsFromOperationalRows, exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
    await exportOperationalWorkbook({
      title: stockItemsText("stock-items.stockItemsSalesHistory"),
      fileName: "stock-items-sales-history.xlsx",
      companyName,
      sheets: [
        {
          name: "Sales History",
          columns: columnsFromOperationalRows(data, {
            orderedHeaders: [
              "Item Code",
              "Item Name",
              "Sale #",
              "Voucher No.",
              "Date",
              "Location",
              "Qty",
              "Rate",
              "Amount",
            ],
          }),
          rows: data,
        },
      ],
    });
  } catch {
    toast({
      title: stockItemsText("stock-items.exportFailed"),
      description: stockItemsText("stock-items.couldNotExportSales"),
      variant: "destructive",
    });
  }
}

/** Builds and downloads the stock items workbook; returns false when nothing matches. */
async function exportStockItemsWorkbook({ companyName, filters, lookups, allowStockRates }: StockItemsExportInput) {
  const searchTerm = filters.debouncedSearch;
  const { headerFilterQuery, selectedGroupFilter, selectedGradeFilter, selectedCategoryFilter } = filters;
  const [allItems, pricesRes, costDubaiRes, aliasesRes] = await Promise.all([
    loadStockItemsForExport({
      search: searchTerm,
      headerFilterQuery,
      stockGroupId: selectedGroupFilter,
      gradeId: selectedGradeFilter,
      categoryId: selectedCategoryFilter,
    }),
    ...fetchStockItemExportExtras(allowStockRates),
  ]);
  if (!aliasesRes.ok || (allowStockRates && (!pricesRes?.ok || !costDubaiRes?.ok))) {
    throw new Error("Failed to fetch stock item pricing or aliases");
  }
  if (allItems.length === 0) return false;
  const locationPrices: {
    stockItemId: number;
    locationId: number;
    locationName: string;
    sellingPrice: string;
  }[] = pricesRes ? await pricesRes.json() : [];
  const costDubaiData: { stockItemId: number; costDubai: string; costDubaiCurrency?: string | null }[] = costDubaiRes
    ? await costDubaiRes.json()
    : [];
  const aliasData: { stockItemId: number; aliasCode: string }[] = await aliasesRes.json();

  const { costDubaiMap, knownCostCurrencies } = resolveStockCostCurrencies(allItems, costDubaiData);
  const { priceMap, aliasMap } = indexStockExportMetadata(locationPrices, aliasData);

  // The typed report schema already converts raw decimal prices to numeric Excel cells.
  const { buildStockItemReportColumns } = await import("@shared/universal-excel/reportSchemas");
  const { exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
  const data = allItems.map((item) => ({
    code: item.code,
    name: item.name,
    barcode: item.barcode || "",
    aliasCodes: (aliasMap.get(item.id) ?? []).join(", "),
    uom: item.uom,
    stockGroup: lookups.groupName(item.stockGroupId) ?? "— No Group —",
    grade: lookups.gradeName(item.gradeId) || "",
    category: lookups.categoryName(item.categoryId) || "",
    defaultSellingPrice: allowStockRates ? item.sellingPrice || "0" : null,
    ...stockCostFields(costDubaiMap.get(item.id), allowStockRates, knownCostCurrencies),
    pricesByLocation: allowStockRates ? (priceMap.get(item.id) ?? {}) : {},
    active: item.active ? stockItemsText("stock-items.yes") : stockItemsText("stock-items.no"),
  }));
  const columns = formatStockPriceColumns(
    buildStockItemReportColumns(lookups.locations),
    allowStockRates,
    knownCostCurrencies
  );
  await exportOperationalWorkbook({
    title: stockItemsText("stock-items.stockItems"),
    fileName: "stock-items.xlsx",
    companyName,
    filters: [
      { label: stockItemsText("stock-items.search"), value: searchTerm || "All" },
      { label: stockItemsText("stock-items.group"), value: String(selectedGroupFilter ?? "All") },
      { label: stockItemsText("stock-items.grade"), value: String(selectedGradeFilter ?? "All") },
      { label: stockItemsText("stock-items.category"), value: String(selectedCategoryFilter ?? "All") },
      ...(headerFilterQuery
        ? [{ label: stockItemsText("stock-items.columnFilters"), value: stockItemsText("stock-items.applied") }]
        : []),
    ],
    allowedColumnTags: allowStockRates ? ["stock-rates", "stock-cost"] : [],
    sheets: [{ name: stockItemsText("stock-items.stockItems"), columns, rows: data }],
  });
  return true;
}

export function useStockItemsExports(input: StockItemsExportInput): StockItemsExports {
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);

  const exportStockItems = async () => {
    if (exporting) return;
    if (!navigator.onLine) {
      toast({
        title: stockItemsText("stock-items.notAvailableOffline"),
        description: stockItemsText("stock-items.exportsRequireAConnection"),
        variant: "destructive",
      });
      return;
    }
    setExporting(true);
    try {
      // Do not request or serialize hidden prices while the page-access
      // response is still loading or this user's stock rate field is hidden.
      if (!(await exportStockItemsWorkbook(input))) {
        toast({
          title: stockItemsText("stock-items.noStockItems"),
          description: stockItemsText("stock-items.noItemsMatchThe"),
        });
      }
    } catch (error) {
      toast({
        title: stockItemsText("stock-items.exportFailed"),
        description: error instanceof Error ? error.message : stockItemsText("stock-items.couldNotExportStock"),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return {
    exportStockItems,
    exportSalesHistory: () => exportSalesHistory(toast, input.companyName),
    exporting,
  };
}
