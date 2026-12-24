/** Loading #77 as the server returns it, and the container loading scanner opened on it. */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import FactoryContainerLoadingScan from "@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan";
import { renderPage, type RenderPageOptions } from "../../pageHarness";

export const ORDER = "/api/factory/customer-orders/77";
export const BALES = `${ORDER}/bales`;

export const bale = { id: 10, baleReference: "REF-1", baleName: "Shirts", articleCode: "A1", weight: "50" };
export const order = {
  id: 77,
  customerId: 1,
  locationId: 11,
  proformaIdUsed: 5,
  containerNotes: "fragile",
  status: "LOADING",
  bales: [bale],
};
export const capacity = {
  proformaId: 5,
  companyId: 1,
  customerId: 1,
  proformaName: "PF-5",
  proformaActive: true,
  currentOrderId: 77,
  requestedTotalQty: 2,
  currentOrderLoadedTotalQty: 1,
  siblingLoadedTotalQty: 0,
  totalConsumedQty: 1,
  remainingTotalQty: 1,
  excessTotalQty: 0,
  articles: [
    {
      articleCode: "A1",
      normalizedArticleCode: "a1",
      isOnProforma: true,
      requestedQty: 2,
      currentOrderLoadedQty: 1,
      siblingLoadedQty: 0,
      totalConsumedQty: 1,
      remainingQty: 1,
      excessQty: 0,
      isFulfilled: false,
      isOverloaded: false,
      productName: "Shirts",
    },
  ],
};

export function openScanner(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<FactoryContainerLoadingScan />, {
    appMode: "factory",
    route: "/factory/sales/loading/new?orderId=77",
    ...rest,
    api: (fake) => {
      fake.get("/api/factory/customers", [{ id: 1, legalName: "Buyer One" }]);
      fake.get("/api/locations", [
        { id: 11, name: "Dock" },
        { id: 12, name: "Yard" },
      ]);
      fake.get("/api/factory/customer-proformas", [
        {
          id: 5,
          name: "PF-5",
          isActive: true,
          lines: [{ id: 1, articleCode: "A1", productName: "Shirts", quantity: 2 }],
        },
      ]);
      fake.get("/api/factory/customer-proformas/5/capacity", capacity);
      fake.get(ORDER, order);
      fake.get(`${ORDER}/ignore-proforma`, { allowed: true, canReview: true, status: "none", pending: [] });
      fake.get(`${ORDER}/bale-removals`, []);
      fake.get("/api/factory/bale-stock-count", { A1: 5 });
      api?.(fake);
    },
  });
}

export type ScannerPage = ReturnType<typeof openScanner>;

export async function scan(page: ScannerPage, code: string) {
  const input = await screen.findByTestId("input-scan-code");
  await waitFor(() => expect(input).toBeEnabled());
  await page.user.type(input, code + "{Enter}");
}
