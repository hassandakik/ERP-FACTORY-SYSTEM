import { sumFinancialInventoryRows } from "@shared/financialErpStockValue";
import type { RowsExportColumn, RowsExportValue } from "@/components/export/RowsExportMenu";
import { resolveUsdDisplayAmount, type CurrencyDisplayState } from "@/contexts/currencyDisplayFormatting";
import type { CombinedStockRow, InventoryLocationOption } from "./locationInventoryTypes";

export function buildCombinedStockExport(
  rows: readonly CombinedStockRow[],
  visibleLocations: readonly InventoryLocationOption[],
  showCategory: boolean,
  hideCost: boolean,
  currency: CurrencyDisplayState
) {
  const project = (value: number) => resolveUsdDisplayAmount(currency, value).amount;
  const columns: RowsExportColumn<CombinedStockRow>[] = [
    { header: "Item Name", type: "text", value: (row) => row.stockItemName },
    { header: "Stock Group", type: "text", value: (row) => row.stockGroupName },
  ];
  const footer: RowsExportValue[] = [`Total (${rows.length} items)`, null];

  if (showCategory) {
    columns.push({ header: "Category", type: "text", value: (row) => row.categoryName });
    footer.push(null);
  }

  for (const location of visibleLocations) {
    columns.push({
      header: location.name,
      type: "number",
      value: (row) => row.qtyByLocationName[location.name] || 0,
    });
    footer.push(rows.reduce((sum, row) => sum + (row.qtyByLocationName[location.name] || 0), 0));
  }

  // Match the table: the location filter hides other location columns but
  // the Total, Avg Cost and Total Value remain the all-location item totals.
  columns.push({ header: "Total", type: "number", value: (row) => row.totalQty });
  footer.push(rows.reduce((sum, row) => sum + row.totalQty, 0));

  if (!hideCost) {
    columns.push(
      { header: "Avg Cost", type: "unit-price", value: (row) => (row.avgCost > 0 ? project(row.avgCost) : null) },
      { header: "Total Value", type: "money", value: (row) => project(row.totalValue) }
    );
    footer.push(null, project(sumFinancialInventoryRows(rows)));
  }

  return { columns, footer, currencyCode: resolveUsdDisplayAmount(currency, 0).currency };
}
