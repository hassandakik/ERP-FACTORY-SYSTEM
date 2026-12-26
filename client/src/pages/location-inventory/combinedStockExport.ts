import { sumFinancialInventoryRows } from "@shared/financialErpStockValue";
import type { RowsExportColumn, RowsExportValue } from "@/components/export/RowsExportMenu";
import { resolveUsdDisplayAmount, type CurrencyDisplayState } from "@/contexts/currencyDisplayFormatting";
import type { CombinedStockRow, InventoryLocationOption } from "./locationInventoryTypes";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

export function buildCombinedStockExport(
  rows: readonly CombinedStockRow[],
  visibleLocations: readonly InventoryLocationOption[],
  showCategory: boolean,
  hideCost: boolean,
  currency: CurrencyDisplayState
) {
  const project = (value: number) => resolveUsdDisplayAmount(currency, value).amount;
  const columns: RowsExportColumn<CombinedStockRow>[] = [
    { header: locationInventoryText("location-inventory.itemName"), type: "text", value: (row) => row.stockItemName },
    {
      header: locationInventoryText("location-inventory.stockGroup2"),
      type: "text",
      value: (row) => row.stockGroupName,
    },
  ];
  const footer: RowsExportValue[] = [`Total (${rows.length} items)`, null];

  if (showCategory) {
    columns.push({
      header: locationInventoryText("location-inventory.category"),
      type: "text",
      value: (row) => row.categoryName,
    });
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
  columns.push({
    header: locationInventoryText("location-inventory.total"),
    type: "number",
    value: (row) => row.totalQty,
  });
  footer.push(rows.reduce((sum, row) => sum + row.totalQty, 0));

  if (!hideCost) {
    columns.push(
      {
        header: locationInventoryText("location-inventory.avgCost"),
        type: "unit-price",
        value: (row) => (row.avgCost > 0 ? project(row.avgCost) : null),
      },
      {
        header: locationInventoryText("location-inventory.totalValue2"),
        type: "money",
        value: (row) => project(row.totalValue),
      }
    );
    footer.push(null, project(sumFinancialInventoryRows(rows)));
  }

  return { columns, footer, currencyCode: resolveUsdDisplayAmount(currency, 0).currency };
}
