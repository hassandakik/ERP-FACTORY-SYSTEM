/** Figures and lookups for the three Stock & Sales Report views. */
import StockInSalesReport from "@/pages/stock-in-sales-report/StockInSalesReport";
import { EXCEL_APPEARANCE } from "../downloads";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const REPORT = "/api/reports/stock-in-sales";

export const metrics = (stockInQty: number, totalSales: number, costProfit = totalSales - 20) => ({
  openingStockQty: 10,
  openingStockValue: 100,
  stockInQty,
  stockInValue: stockInQty * 10,
  stockInAvgRate: 10,
  stockAdjustmentQty: 0,
  stockAdjustmentValue: 0,
  totalAvailableQty: 10 + stockInQty,
  stockOutQty: 2,
  stockOutValue: 20,
  closingStockQty: 8 + stockInQty,
  closingStockValue: (8 + stockInQty) * 10,
  totalSales,
  costOfSales: 20,
  costProfit,
  avgProfitPerBale: 5,
});

export function openReport(query = "", options: RenderPageOptions = {}) {
  const route = `/stock-in-sales-report${query}`;
  window.history.replaceState(null, "", route);
  return renderPage(<StockInSalesReport />, {
    role: "Admin",
    ...options,
    route,
    api: (api) => {
      api.get("/api/locations", [
        { id: 1, name: "Main" },
        { id: 2, name: "Branch" },
      ]);
      api.get("/api/stock-groups", [
        { id: 7, name: "Tops" },
        { id: 8, name: "Shoes" },
      ]);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
}
