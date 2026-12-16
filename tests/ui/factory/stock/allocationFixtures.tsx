/** Mount the V5 Stock Allocation overview over one allocation snapshot. */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import FactoryStockAllocationV5 from "@/pages/factory/factorystockallocationv5/FactoryStockAllocationV5";
import type { V5Row, V5Totals } from "@/pages/factory/factorystockallocationv5/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const ALLOCATION_URL = "/api/factory/v5/stock-allocation";

const PF_ALPHA = {
  proformaId: 100,
  proformaName: "PF Alpha",
  customerId: 5,
  customerName: "Acme Traders",
  lineQty: 12,
  containerCount: 3,
  totalExpected: 12,
};

export const ROWS: V5Row[] = [
  {
    articleCode: "B2",
    productName: "Beta Bales",
    categoryName: "Synthetic",
    stockAvailable: 3,
    expectedToLoad: 5,
    totalLoaded: 0,
    freeToPromise: -2,
    totalKg: 150,
    proformaDetails: [
      {
        ...PF_ALPHA,
        containers: [
          { orderId: 501, containerName: "CT-1", status: "DRAFT", expectedQty: 5, loadedQty: 0, remainingQty: 5 },
        ],
      },
    ],
  },
  {
    articleCode: "A1",
    productName: "Alpha Bales",
    categoryName: "Cotton",
    stockAvailable: 20,
    expectedToLoad: 12,
    totalLoaded: 5,
    freeToPromise: 8,
    totalKg: 1000,
    proformaDetails: [
      {
        ...PF_ALPHA,
        containers: [
          { orderId: 501, containerName: "CT-1", status: "DRAFT", expectedQty: 6, loadedQty: 0, remainingQty: 6 },
          { orderId: 502, containerName: "CT-2", status: "LOADING", expectedQty: 6, loadedQty: 2, remainingQty: 4 },
          { orderId: 503, containerName: "CT-OLD", status: "SHIPPED", expectedQty: 3, loadedQty: 3, remainingQty: 0 },
        ],
      },
    ],
  },
  {
    articleCode: "W3",
    productName: "Wiper Rags",
    stockAvailable: 10,
    expectedToLoad: 0,
    totalLoaded: 0,
    freeToPromise: 10,
    totalKg: 0,
    proformaDetails: [],
  },
  {
    articleCode: "Z4",
    productName: "Zero Item",
    categoryName: "Cotton",
    stockAvailable: 0,
    expectedToLoad: 0,
    totalLoaded: 0,
    freeToPromise: 0,
    totalKg: 0,
    proformaDetails: [],
  },
];

export const TOTALS: V5Totals = {
  stockAvailable: 1233,
  expectedToLoad: 17,
  totalLoaded: 5,
  freeToPromise: 1216,
  totalKg: 1150,
  shortageCount: 1,
};

export function snapshot(rows: V5Row[] = ROWS, totals: V5Totals = TOTALS) {
  return { rows, totals, productNames: {}, total: rows.length, page: 1, limit: 250, totalPages: 1 };
}

export interface AllocationOptions extends RenderPageOptions {
  rows?: V5Row[];
}

export function openAllocation(options: AllocationOptions = {}): RenderedPage {
  const { rows = ROWS, ...rest } = options;
  return renderPage(<FactoryStockAllocationV5 />, {
    route: "/factory/stock-allocation-v5",
    appMode: "factory",
    company: { companyType: "factory" },
    ...rest,
    api: (api) => {
      api.get(ALLOCATION_URL, snapshot(rows));
      api.get("/api/factory/mhd-view", { revision: 1, rows: [], products: [] });
      rest.api?.(api);
    },
  });
}

/** The desktop table row for an article (the phone cards repeat the same text). */
export async function tableRow(code: string): Promise<HTMLElement> {
  return screen.findByTestId(`row-v5-${code}`);
}

/** Expand an article row and return the scope of the whole desktop table. */
export async function expand(page: RenderedPage, code: string) {
  const row = await tableRow(code);
  await page.user.click(within(row).getByRole("button"));
  return within(defined(row.closest("table"), "row.closest('table')"));
}

/** The value shown on a summary card, found by its label. */
export function card(label: string): string {
  return screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent ?? "";
}
