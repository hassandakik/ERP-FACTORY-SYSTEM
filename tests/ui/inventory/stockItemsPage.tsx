/** Mount the Stock Items page with one page of items and its lookup lists. */
import React from "react";
import { screen } from "@testing-library/react";
import StockItems from "@/pages/stock-hub/StockItems";
import type { StockItem } from "@/pages/stockitems/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const APPLE: StockItem = {
  id: 1,
  code: "A1",
  name: "Apple",
  barcode: "123",
  uom: "BL",
  stockGroupId: 1,
  gradeId: 2,
  categoryId: 3,
  sellingPrice: "12.5",
  active: true,
  companyId: 1,
};
export const BANANA: StockItem = {
  ...APPLE,
  id: 2,
  code: "B1",
  name: "Banana",
  barcode: null,
  stockGroupId: null,
  gradeId: null,
  categoryId: null,
  sellingPrice: "0",
  active: false,
};
export const GROUPS = [{ id: 1, code: "FR", name: "Fruit" }];
export const GRADES = [{ id: 2, name: "Grade A", active: true }];
export const CATEGORIES = [
  { id: 3, name: "Summer", active: true },
  { id: 4, name: "Winter", active: true },
];
export const LOCATIONS = [{ id: 5, code: "WH", name: "Warehouse" }];

export function itemsPage(data: StockItem[], page = 1, pageSize = 100) {
  return { data, page, pageSize, total: data.length, totalPages: Math.max(1, Math.ceil(data.length / pageSize)) };
}

export function openStockItems(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<StockItems />, {
    route: "/stock-items",
    ...options,
    api: (api) => {
      api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [], hiddenErpCostFields: [] });
      // Without ?page the server answers the flat list the adjust dialog reads.
      api.get("/api/stock-items", ({ query }) => (query.has("page") ? itemsPage([APPLE, BANANA]) : [APPLE, BANANA]));
      api.get("/api/stock-groups", GROUPS);
      api.get("/api/stock-grades", GRADES);
      api.get("/api/stock-categories", CATEGORIES);
      api.get("/api/locations", LOCATIONS);
      api.get("/api/stock-items/all-code-aliases", [{ stockItemId: 1, aliasCode: "OLD-A" }]);
      options.api?.(api);
    },
  });
}

export async function waitForItems(): Promise<void> {
  await screen.findByTestId("row-stock-item-1");
}

/** Choose an option from a Radix select by its accessible name. */
export async function choose(page: RenderedPage, combobox: string, option: string): Promise<void> {
  await page.user.click(screen.getByRole("combobox", { name: combobox }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

/** Open the Manage menu and pick one of its items. */
export async function manage(page: RenderedPage, testId: string): Promise<void> {
  await page.user.click(screen.getByTestId("button-manage-dropdown"));
  await page.user.click(await screen.findByTestId(testId));
}
