/** Mount Supplier Profit Check with one supplier and a small analysis. */
import { screen } from "@testing-library/react";
import SupplierProfitCheck from "@/pages/supplierprofitcheck/SupplierProfitCheck";
import { choose } from "../pageControls";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const BASE = "/api/supplier-profit-check";

export const item = (stockItemId: number, name: string, over: Record<string, unknown> = {}) => ({
  stockItemId,
  code: `C${stockItemId}`,
  name,
  stockGroupId: null,
  stockGroupName: null,
  currentStock: 5,
  salesQty: 12,
  avgSellingPrice: 30,
  groupSellingPrice: null,
  poPrice: 20,
  poPriceSource: "supplier_po",
  inventoryAvgCost: 18,
  nCost: 19,
  configPrice: 25,
  offloadingCost: 0,
  profitPercent: null,
  status: "profitable",
  proformaQty: null,
  proformaBarcode: null,
  ...over,
});

export const analysis = [
  item(1, "Shirts"),
  item(2, "Trousers", { avgSellingPrice: 15, status: "losing" }),
  item(3, "New bags", { avgSellingPrice: null, poPrice: null, status: "no_sales_data", salesQty: 0 }),
];

export async function openCheck(options: RenderPageOptions = {}): Promise<RenderedPage> {
  localStorage.clear();
  const page = renderPage(<SupplierProfitCheck />, {
    role: "Admin",
    ...options,
    api: (api) => {
      api.get("/api/suppliers", [{ id: 4, code: "S4", legalName: "Atlas Traders" }]);
      api.get("/api/suppliers/4/proformas", [{ id: 31, reference: "PF-31" }]);
      api.get("/api/stock-groups", [{ id: 8, name: "Bags" }]);
      api.get(`${BASE}/location-groups`, [{ id: 6, name: "North" }]);
      api.get(`${BASE}/po-overrides`, []);
      api.put(`${BASE}/po-overrides`, {});
      api.post(`${BASE}/analyze`, analysis);
      options.api?.(api);
    },
  });
  await screen.findByTestId("select-supplier");
  await choose(page, "select-supplier", "Atlas Traders");
  return page;
}
