/**
 * Fixtures and page helpers for the Factory customers directory.
 */
import React from "react";
import FactoryCustomers from "@/pages/factory/factorycustomers/FactoryCustomers";
import type { Customer } from "@/pages/factory/factorycustomers/types";
import { renderPage, type RenderPageOptions } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { FACTORY_AXE } from "./factoryTestKit";

export function customer(overrides: Partial<Customer> & Pick<Customer, "id" | "legalName">): Customer {
  return {
    code: `C${String(overrides.id).padStart(3, "0")}`,
    phone: null,
    openingBalance: null,
    openingBalanceSide: null,
    active: true,
    paymentTermsDays: null,
    balance: 0,
    balanceSide: "Dr",
    ...overrides,
  };
}

/** Two debit balances, one credit balance and one settled customer. */
export const CUSTOMERS: Customer[] = [
  customer({ id: 1, legalName: "Atlas Traders", phone: "+260 977 111", balance: 12500.5, paymentTermsDays: 30 }),
  customer({ id: 2, legalName: "Beta Mills", balance: 3000, balanceSide: "Cr", paymentTermsDays: 21 }),
  customer({ id: 3, legalName: "Zero Settled", balance: 0 }),
  customer({ id: 4, legalName: "Delta Wholesale", balance: 750 }),
];

/** The directory reads structured pages (`?page=N&limit=250`); one page holds every row here. */
export const customerPage = (rows: Customer[]) => ({ items: rows, hasMore: false });

export interface OpenCustomersOptions extends Omit<RenderPageOptions, "api"> {
  customers?: Customer[] | ((api: FakeApi) => void);
  api?: (api: FakeApi) => void;
}

export function openCustomers(options: OpenCustomersOptions = {}) {
  const { customers = CUSTOMERS, api, ...rest } = options;
  return renderPage(<FactoryCustomers />, {
    company: { id: 1, companyType: "factory" },
    appMode: "factory",
    route: "/factory/customers",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      if (typeof customers === "function") customers(fake);
      else fake.get("/api/factory/customers", customerPage(customers));
      api?.(fake);
    },
  });
}
