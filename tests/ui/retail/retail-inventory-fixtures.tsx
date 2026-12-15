/**
 * Shared data and mount helpers for the Retail inventory, catalog, product
 * editor and label tests in this folder. Every screen is mounted through the
 * shared page harness with a Retail company, so the real queries, mutations,
 * role checks and the app's confirmation host run.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import RetailInventory from "@/pages/retail/RetailInventory";
import { ConfirmHost } from "@/components/ConfirmHost";
import type {
  Brand,
  Location,
  RetailCatalogOverview,
  RetailCatalogPage,
  RetailInventoryFilterFacets,
  RetailProduct,
  RetailVariant,
} from "@/pages/retail/retailInventoryTypes";
import type { FakeApi } from "../fakeApi";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const MAIN: Location = { id: 1, code: "MAIN", name: "Main Store" };
export const MALL: Location = { id: 2, code: "MALL", name: "City Mall" };
export const ZARA: Brand = { id: 7, name: "Zara", isNoBrand: false };
export const NO_BRAND_ROW: Brand = { id: 99, name: "Other / No Brand", isNoBrand: true };

export function variant(overrides: Partial<RetailVariant> & { id: number }): RetailVariant {
  return {
    color: "Black",
    size: "M",
    imageUrls: [],
    barcode: "200000000" + overrides.id,
    sku: null,
    cost: 10,
    sellingPrice: 25,
    lowStockThreshold: 2,
    active: true,
    quantity: 0,
    stocks: [],
    ...overrides,
  };
}

/** A variant whose total quantity is the sum of its per-location stock. */
export function stocked(
  id: number,
  color: string,
  size: string,
  perLocation: Array<[Location, number]>,
  extra: Partial<RetailVariant> = {}
) {
  return variant({
    id,
    color,
    size,
    quantity: perLocation.reduce((sum, [, quantity]) => sum + quantity, 0),
    stocks: perLocation.map(([location, quantity]) => ({
      locationId: location.id,
      locationName: location.name,
      quantity,
    })),
    ...extra,
  });
}

export function product(overrides: Partial<RetailProduct> & { id: number; variants: RetailVariant[] }): RetailProduct {
  const colors = [...new Set(overrides.variants.map((row) => row.color))];
  const sizes = [...new Set(overrides.variants.map((row) => row.size))];
  const prices = overrides.variants.map((row) => row.sellingPrice);
  return {
    code: "RTL-" + overrides.id,
    name: "Product " + overrides.id,
    category: "Jackets",
    description: null,
    imageUrls: [],
    active: true,
    brand: { id: ZARA.id, name: ZARA.name },
    availableColors: colors,
    availableSizes: sizes,
    totalQuantity: overrides.variants.reduce((sum, row) => sum + row.quantity, 0),
    minSellingPrice: Math.min(...prices),
    maxSellingPrice: Math.max(...prices),
    ...overrides,
  };
}

/** Linen jacket: Black M (3 Main + 2 Mall), Black L (1 Main, low), Red M (none). */
export const JACKET = product({
  id: 11,
  name: "Linen Jacket",
  variants: [
    stocked(
      101,
      "Black",
      "M",
      [
        [MAIN, 3],
        [MALL, 2],
      ],
      { sellingPrice: 40 }
    ),
    stocked(102, "Black", "L", [[MAIN, 1]], { sellingPrice: 45 }),
    stocked(103, "Red", "M", [[MAIN, 0]], { sellingPrice: 40 }),
  ],
});

/** Cotton tee: one White S variant, 12 units at the Mall. */
export const TEE = product({
  id: 12,
  name: "Cotton Tee",
  category: "Shirts",
  brand: { id: null, name: "Other / No Brand" },
  variants: [stocked(201, "White", "S", [[MALL, 12]], { sellingPrice: 9.5 })],
});

export const OVERVIEW: RetailCatalogOverview = {
  productCount: 2,
  variantCount: 4,
  stockUnits: 18,
  inventoryValue: 1234.5,
  locations: [
    { locationId: MAIN.id, stockUnits: 4, inventoryValue: 40 },
    { locationId: MALL.id, stockUnits: 14, inventoryValue: 1194.5 },
  ],
};

export const FACETS: RetailInventoryFilterFacets = {
  colors: ["Black", "Red", "White"],
  sizes: ["S", "M", "L"],
  categories: ["Jackets", "Shirts"],
  brandKeys: [String(ZARA.id), "none"],
  hasUncategorized: true,
};

export function catalogPage(items: RetailProduct[], extra: Partial<RetailCatalogPage> = {}): RetailCatalogPage {
  return { items, total: items.length, page: 1, pageSize: 60, totalPages: items.length ? 1 : 0, ...extra };
}

export interface InventoryOptions extends Omit<RenderPageOptions, "company"> {
  products?: RetailProduct[] | ((query: URLSearchParams) => RetailCatalogPage);
  route?: string;
}

/** Register the endpoints the inventory workspace reads. */
export function inventoryApi(api: FakeApi, products: InventoryOptions["products"] = [JACKET, TEE]) {
  api.get("/api/retail/brands", [ZARA, NO_BRAND_ROW]);
  api.get("/api/locations", [MAIN, MALL]);
  api.get("/api/retail/catalog-facets", ({ query }) =>
    query.get("overview") === "1" ? { colors: [], sizes: [], categories: [], overview: OVERVIEW } : FACETS
  );
  api.get("/api/retail/products-page", ({ query }) =>
    typeof products === "function" ? products(query) : catalogPage(products)
  );
}

/** Mount the Retail inventory workspace (or a product page) with the app's confirmation dialog host. */
export function openInventory(options: InventoryOptions = {}): RenderedPage {
  const { products, api, route = "/retail/inventory", ...rest } = options;
  return renderPage(
    <>
      <RetailInventory />
      <ConfirmHost />
    </>,
    {
      route,
      company: { companyType: "retail" },
      ...rest,
      api: (fake) => {
        inventoryApi(fake, products);
        api?.(fake);
      },
    }
  );
}

/** The grid card of one product, found by its brand button. */
export async function findCard(name: string): Promise<ReturnType<typeof within>> {
  // Wait for the named card: the previous page's cards stay on screen until the next page arrives.
  const card = await waitFor(() => {
    const match = screen
      .queryAllByTestId("retail-catalog-item")
      .find((element) => element.querySelector(`[title="${name}"]`) !== null);
    if (!match) throw new Error(`No catalog card for ${name}`);
    return match;
  });
  return within(card);
}

/** Last products-page request's query string, as an object. */
export function lastCatalogQuery(page: RenderedPage): Record<string, string> {
  const calls = page.api.callsTo("GET", "/api/retail/products-page");
  return Object.fromEntries(calls[calls.length - 1].query.entries());
}
