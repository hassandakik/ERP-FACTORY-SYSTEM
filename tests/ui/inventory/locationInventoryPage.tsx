/** Mount the Location Inventory page with two locations and one location's stock. */
import React from "react";
import { screen } from "@testing-library/react";
import LocationInventory from "@/pages/LocationInventory";
import type { InventoryItem, InventoryLocation } from "@/pages/location-inventory/locationInventoryTypes";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const WAREHOUSE: InventoryLocation = {
  id: 5,
  code: "WH",
  name: "Warehouse A",
  city: null,
  state: null,
  country: null,
  supplierPartnerPayableDeductionPerQty: "1.5",
  whatsappGroupChatId: "chat-1",
  whatsappGroupName: "Stock Team",
  whatsappStockReportsEnabled: true,
};

export const SHOP: InventoryLocation = {
  id: 6,
  code: "SH",
  name: "Shop B",
  city: null,
  state: null,
  country: null,
  whatsappGroupChatId: null,
  whatsappGroupName: null,
  whatsappStockReportsEnabled: false,
};

export const CATEGORIES = [
  { id: 3, name: "Summer", active: true },
  { id: 4, name: "Winter", active: true },
];

export function stockRow(overrides: Partial<InventoryItem> & Pick<InventoryItem, "stockItemId">): InventoryItem {
  return {
    inventoryId: overrides.stockItemId * 10,
    locationId: WAREHOUSE.id,
    locationName: WAREHOUSE.name,
    quantity: "0",
    averageRate: "0",
    totalValue: "0",
    stockItemCode: `C${overrides.stockItemId}`,
    stockItemName: `Item ${overrides.stockItemId}`,
    stockItemUom: "BL",
    stockGroupId: 1,
    stockGroupName: "Fruit",
    stockGroupCode: "FR",
    stockItemActive: true,
    categoryId: 3,
    categoryName: "Summer",
    ...overrides,
  };
}

/**
 * Fruit: Apple 10 × 2.50 + Banana 4 × 1.25 = 14 BL worth $30 (avg 2.14), plus a zero-stock Pear.
 * Clothes: Coat −2 × 30 = −2 BL worth −$60 (negative stock lowers the value).
 */
export const APPLE = stockRow({ stockItemId: 11, stockItemName: "Apple", quantity: "10", averageRate: "2.5", totalValue: "25.00" });
export const BANANA = stockRow({ stockItemId: 12, stockItemName: "Banana", quantity: "4", averageRate: "1.25", totalValue: "5.00" });
export const PEAR = stockRow({ stockItemId: 13, stockItemName: "Pear", quantity: "0", averageRate: "3" });
export const COAT = stockRow({
  stockItemId: 21,
  stockItemName: "Coat",
  quantity: "-2",
  averageRate: "30",
  totalValue: "-60.00",
  stockGroupId: 2,
  stockGroupName: "Clothes",
  stockGroupCode: "CL",
  categoryId: 4,
  categoryName: "Winter",
});
export const WAREHOUSE_STOCK = [APPLE, BANANA, PEAR, COAT];

export function openLocationInventory(options: RenderPageOptions & { stockQueryEnabled?: boolean } = {}): RenderedPage {
  const { stockQueryEnabled, ...rest } = options;
  return renderPage(<LocationInventory stockQueryEnabled={stockQueryEnabled} />, {
    route: "/location-inventory",
    ...rest,
    api: (api) => {
      api.get("/api/locations", [WAREHOUSE, SHOP]);
      api.get("/api/inventory/negative", []);
      api.get("/api/location-inventory/whatsapp/capability", { canManage: true });
      api.get("/api/location-inventory/whatsapp/cost-capability", { canSendWithCost: true });
      api.get("/api/stock-categories", CATEGORIES);
      api.get("/api/locations/:id/inventory", ({ params }) => (params.id === "5" ? WAREHOUSE_STOCK : []));
      rest.api?.(api);
    },
  });
}

/** Open a location card from the landing grid. */
export async function openLocation(page: RenderedPage, name = WAREHOUSE.name): Promise<void> {
  await page.user.click(await screen.findByRole("button", { name: `Open inventory for ${name}` }));
}

/** Open the Warehouse A location and wait for its stock groups. */
export async function openWarehouseGroups(page: RenderedPage): Promise<void> {
  await openLocation(page);
  await screen.findByTestId("row-group-1");
}
