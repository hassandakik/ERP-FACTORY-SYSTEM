/** The factory suppliers screen over a small company: one broker with two linked suppliers, and two on their own. */
import { fireEvent, screen, within } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactorySuppliers from "@/pages/factory/factory-suppliers/FactorySuppliers";
import { renderPage, type RenderPageOptions } from "../../pageHarness";

export const SUPPLIERS = "/api/factory/suppliers";
export const BALANCES = `${SUPPLIERS}/with-balances`;

/** A row of GET /api/factory/suppliers/with-balances. */
export function supplier(id: number, name: string, extra: object = {}) {
  return {
    id,
    companyId: 1,
    name,
    contactPerson: null,
    phone: null,
    email: null,
    address: null,
    notes: null,
    parentId: null,
    isActive: true,
    isBroker: false,
    openingBalance: "0",
    totalContainers: 2,
    pendingContainers: 0,
    receivedContainers: 2,
    totalKg: "1000",
    totalValue: "0",
    lastContainerDate: null,
    usdEquivalentBalance: "0",
    usdEquivalentMissingRates: [],
    settlementBalances: [],
    currencyBalances: [],
    ...extra,
  };
}

export const company = () => [
  supplier(1, "Atlas Brokers", {
    isBroker: true,
    totalContainers: 5,
    pendingContainers: 4,
    otwByCurrency: { EUR: 2, USD: 1, GBP: 1 },
    usdEquivalentBalance: "500",
    settlementBalances: [{ currencyCode: "EUR", balance: "400" }],
    currencyBalances: [{ currencyCode: "EUR", balance: 400 }],
    brokerStatementBalances: [{ currencyCode: "EUR", balance: "400", isBrokerPool: true }],
  }),
  supplier(2, "Lyon Textiles", {
    parentId: 1,
    totalContainers: 1,
    pendingContainers: 1,
    lastContainerDate: "2026-03-04",
    currencyBalances: [
      { currencyCode: "EUR", balance: 250 },
      { currencyCode: "USD", balance: 10 },
    ],
  }),
  supplier(3, "Porto Rags", { parentId: 1, isActive: false }),
  supplier(4, "Berlin Recycling", {
    contactPerson: "Uma",
    phone: "555",
    usdEquivalentBalance: null,
    usdEquivalentMissingRates: ["GBP"],
    settlementBalances: [
      { currencyCode: "GBP", balance: "80" },
      { currencyCode: "USD", balance: "5" },
    ],
    currencyBalances: [{ currencyCode: "GBP", balance: 80 }],
  }),
  supplier(5, "Cairo Cotton", { usdEquivalentBalance: "-120.5" }),
  supplier(6, "Dormant Mills", { isActive: false }),
];

export function openSuppliers(options: RenderPageOptions = {}) {
  return renderPage(<FactorySuppliers />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get(BALANCES, company());
      api.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Atlas",
      });
      options.api?.(api);
    },
  });
}
export type SuppliersPage = ReturnType<typeof openSuppliers>;

export async function choose(page: SuppliersPage, supplierId: number, item: string) {
  await page.user.click(await screen.findByTestId(`btn-menu-supplier-${supplierId}`));
  await page.user.click(await screen.findByRole("menuitem", { name: item }));
}
export const dialog = async (name: string | RegExp) => within(await screen.findByRole("dialog", { name }));
export const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

export async function pick(page: SuppliersPage, select: HTMLElement, option: string) {
  await page.user.click(select);
  await page.user.click(await screen.findByRole("option", { name: option }));
}
