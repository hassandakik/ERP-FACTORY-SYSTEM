/** One factory location with two products in stock, a cash and an expense account, and a credit customer. */
import { screen } from "@testing-library/react";
import FactoryPOS from "@/pages/factory/factorypos/FactoryPOS";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { pickOption } from "../pickers";

export const SALE = "/api/factory/pos/sale";
export const SALES = "/api/factory/pos/sales";
export const STOCK = "/api/factory/location-inventory/5";
export const LOOKUP = "/api/factory/pos/ref-sacs/lookup";

export const jeans = {
  productId: 11,
  productName: "Jeans A",
  articleCode: "J-11",
  category: "Jeans",
  quantity: 2,
  totalWeight: 90,
  sellingPrice: "50.00",
  referenceNumbers: ["AB.123"],
};
export const shirts = {
  productId: 12,
  productName: "Shirts B",
  articleCode: "S-12",
  category: null,
  quantity: 0,
  totalWeight: 0,
  sellingPrice: "0",
};
/** A sale row as POST and GET return it. */
export const sale = (changes = {}) => ({
  id: 9,
  companyId: 1,
  saleNumber: "FPS-9",
  txDate: "2026-06-15",
  locationId: 5,
  customerId: null,
  customerName: null,
  paymentType: "CASH",
  depositAmount: "0",
  totalAmount: "50.00",
  currencyCode: "USD",
  cashAccountId: 4,
  notes: null,
  expensesJson: null,
  status: "POSTED",
  hasRefSacs: false,
  ...changes,
});
export const sack = (reference: string, changes = {}) => ({
  companyId: 1,
  locationId: 5,
  referenceNumber: reference,
  productId: 30,
  productName: "Mixed sack",
  articleCode: "M-1",
  weightKg: "42.5",
  sellingPrice: "120.00",
  currencyCode: "USD",
  ...changes,
});

export function openPos({ api, ...options }: RenderPageOptions = {}) {
  const route = options.route ?? "/factory/pos";
  window.history.replaceState(null, "", route);
  return renderPage(<FactoryPOS />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    route,
    api: (fake) => {
      fake.get("/api/locations", [
        { id: 5, name: "Main shop" },
        { id: 6, name: "Depot" },
      ]);
      fake.get("/api/factory/customers", [
        { id: 7, legalName: "Acme Ltd", name: "Acme", balance: "30.00", balanceSide: "Cr" },
        { id: 8, legalName: null, name: null, balance: null, balanceSide: null },
      ]);
      fake.get("/api/factory/pos/account-options", [
        { id: 4, name: "Main cash", accountType: "Cash" },
        { id: 61, name: "Transport", accountType: "Expense" },
      ]);
      fake.get(STOCK, [jeans, shirts]);
      fake.get("/api/factory/location-inventory/6", []);
      api?.(fake);
    },
  });
}

/** Chooses the shop and types into the desktop search, ending with Enter as a barcode scanner does. */
export async function scan(page: RenderedPage, ...codes: string[]) {
  if (!screen.getByTestId("select-location").textContent?.includes("Main shop")) {
    await screen.findByTestId("select-location");
    await pickOption(page, "select-location", "Main shop");
    await screen.findByTestId("card-product-11");
  }
  for (const code of codes) {
    await page.user.clear(screen.getByTestId("input-product-search"));
    await page.user.type(screen.getByTestId("input-product-search"), `${code}{Enter}`);
  }
}
