/** Mount the full-page V5 Create / Edit Proforma screens over one stock allocation snapshot. */
import React from "react";
import { screen } from "@testing-library/react";
import FactoryStockAllocationV5CreateProforma from "@/pages/factory/stock-allocation-v5-proforma/FactoryStockAllocationV5CreateProforma";
import FactoryStockAllocationV5EditProforma from "@/pages/factory/stock-allocation-v5-proforma/FactoryStockAllocationV5EditProforma";
import type { V5AllocationRow } from "@/lib/v5AllocationPaginationClient";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const ALLOCATION_URL = "/api/factory/v5/stock-allocation";

function row(
  overrides: Partial<V5AllocationRow> & Pick<V5AllocationRow, "articleCode" | "productName">
): V5AllocationRow {
  return {
    stockAvailable: 0,
    totalLoaded: 0,
    expectedToLoad: 0,
    freeToPromise: 0,
    totalKg: 0,
    proformaDetails: [],
    ...overrides,
  };
}

export const ROWS: V5AllocationRow[] = [
  row({
    articleCode: "A1",
    productName: "Alpha Bales",
    categoryName: "Cotton",
    stockAvailable: 20,
    currentStock: 15,
    totalLoaded: 5,
    freeToPromise: 15,
  }),
  row({
    articleCode: "B2",
    productName: "Beta Bales",
    categoryName: "Synthetic",
    stockAvailable: 3,
    currentStock: 3,
    freeToPromise: 3,
  }),
  row({ articleCode: "W3", productName: "Wiper Rags", stockAvailable: 10, currentStock: 10, freeToPromise: 10 }),
  row({
    articleCode: "Z4",
    productName: "Zero Item",
    categoryName: "Cotton",
    stockAvailable: 0,
    currentStock: 0,
    freeToPromise: -2,
  }),
];

export const PRODUCTS = [
  { id: 1, code: "A1", articleCode: null, weightPerBaleKg: "50", sellingPrice: "40", productionPrice: "30" },
  { id: 2, code: "B2", articleCode: null, weightPerBaleKg: "60.5", sellingPrice: "55", productionPrice: "45" },
  { id: 3, code: "W3", articleCode: null, weightPerBaleKg: null, sellingPrice: null, productionPrice: null },
];

export const CUSTOMERS = [
  { id: 5, legalName: "Acme Traders" },
  { id: 6, legalName: "Beta Imports" },
];

export function snapshot(rows: V5AllocationRow[] = ROWS) {
  return { rows, productNames: {}, totals: {}, total: rows.length, page: 1, limit: 250, totalPages: 1 };
}

export interface V5Options extends RenderPageOptions {
  rows?: V5AllocationRow[];
}

function withV5Api(rest: RenderPageOptions, rows: V5AllocationRow[]): RenderPageOptions["api"] {
  return (api) => {
    api.get(ALLOCATION_URL, snapshot(rows));
    api.get("/api/factory/customers", CUSTOMERS);
    api.get("/api/factory/bale-products", PRODUCTS);
    api.get("/api/factory/customer-price-lists/:id", []);
    rest.api?.(api);
  };
}

export function openCreate(options: V5Options = {}): RenderedPage {
  const { rows = ROWS, ...rest } = options;
  window.localStorage.clear();
  return renderPage(<FactoryStockAllocationV5CreateProforma />, {
    route: "/factory/stock-allocation-v5/proformas/new",
    appMode: "factory",
    company: { companyType: "factory" },
    ...rest,
    api: withV5Api(rest, rows),
  });
}

export function openEdit(route: string, options: V5Options = {}): RenderedPage {
  const { rows = ROWS, ...rest } = options;
  return renderPage(<FactoryStockAllocationV5EditProforma />, {
    route,
    path: route.startsWith("/factory/invoicing")
      ? "/factory/invoicing/proformas/:id/edit"
      : "/factory/stock-allocation-v5/proformas/:id/edit",
    appMode: "factory",
    company: { companyType: "factory" },
    ...rest,
    api: withV5Api(rest, rows),
  });
}

/** The summary tile figure under a label in the page header. */
export function tile(label: string): string | null {
  return screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent ?? null;
}

export async function typeQty(page: RenderedPage, code: string, value: string) {
  const input = screen.getByTestId(`input-v5-qty-${code}`);
  await page.user.clear(input);
  if (value) await page.user.type(input, value);
}
