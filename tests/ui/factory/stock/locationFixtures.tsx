/** Mount Location Inventory over two locations and a small bale stock. */
import React from "react";
import { screen } from "@testing-library/react";
import FactoryLocationInventory from "@/pages/factory/factory-location-inventory/FactoryLocationInventory";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const INV_URL = "/api/factory/location-inventory/11";

export const INVENTORY = [
  {
    productId: 7,
    productName: "Shirts",
    articleCode: "SH-1",
    categoryId: 10,
    category: "Tops",
    baleCount: 10,
    loadingCount: 2,
    totalWeight: 450,
    totalCost: 80,
    productionPrice: 8,
    sellingPrice: "12",
  },
  {
    productId: 8,
    productName: "Pants",
    articleCode: "PT-1",
    categoryId: 20,
    category: "Bottoms",
    baleCount: 4,
    loadingCount: 0,
    totalWeight: 200,
    totalCost: 36,
    productionPrice: 9,
    sellingPrice: "15",
  },
  {
    productId: 30,
    productName: "Cotton Wipers",
    articleCode: "WP-1",
    categoryId: 30,
    category: "Wipers",
    baleCount: 3,
    loadingCount: 0,
    totalWeight: 150.5,
    totalCost: 6,
    productionPrice: 2,
    sellingPrice: "4.5",
  },
];

export const LOCATIONS = [
  { id: 11, name: "Main", code: "MN" },
  { id: 12, name: "Yard", code: "YD" },
];

export function openLocations(options: RenderPageOptions = {}): RenderedPage {
  window.history.replaceState(null, "", "/factory/location-inventory");
  window.localStorage.clear();
  return renderPage(<FactoryLocationInventory />, {
    route: "/factory/location-inventory",
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get("/api/locations", LOCATIONS);
      api.get(INV_URL, INVENTORY);
      api.get(INV_URL + "/available", INVENTORY);
      api.get("/api/factory/bale-products", [
        { id: 9, articleCode: "JK-1", name: "Jackets", sellingPrice: "20", productionPrice: "11", categoryId: 10 },
      ]);
      api.get("/api/factory/categories", [
        { id: 10, name: "Tops" },
        { id: 20, name: "Bottoms" },
      ]);
      options.api?.(api);
    },
  });
}

/** Open the product view of the Main location. */
export async function openMain(options: RenderPageOptions = {}): Promise<RenderedPage> {
  const page = openLocations(options);
  await page.user.click(await screen.findByTestId("row-location-11"));
  await screen.findByTestId("row-product-7");
  return page;
}

/** Cell texts of a product row. */
export function productRow(id: number | string): string[] {
  return Array.from(screen.getByTestId(`row-product-${id}`).querySelectorAll("td")).map((td) => td.textContent ?? "");
}
