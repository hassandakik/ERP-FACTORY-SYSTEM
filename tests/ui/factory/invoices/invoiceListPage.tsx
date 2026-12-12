/**
 * Fixtures and page helpers for the Factory Invoices list (loadings grouped by
 * customer, with Loading / Verified / Finalized tabs).
 */
import React from "react";
import { screen } from "@testing-library/react";
import FactoryInvoices from "@/pages/factory/factoryinvoices/FactoryInvoices";
import type { Customer, CustomerOrder } from "@/pages/factory/factoryinvoices/types";
import { renderPage, type RenderPageOptions } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { FACTORY_AXE } from "./factoryTestKit";

// The scheduled / available container tables under the list (containers slice) have unlabeled action headers.
const LIST_AXE = {
  disableRules: [...FACTORY_AXE.disableRules, "empty-table-header"],
  reason: "outside the app shell; container tables below the list have unlabeled action headers",
};

export function order(overrides: Partial<CustomerOrder> & Pick<CustomerOrder, "id">): CustomerOrder {
  return {
    companyId: 1,
    customerId: 3,
    orderDate: "2026-08-20",
    status: "LOADING",
    subtotalBales: "0",
    freightAmount: "0",
    otherChargesTotal: "0",
    grandTotal: "0",
    totalQtyBales: 0,
    totalWeightKg: "0",
    proformaExpectedBales: "0",
    loadedNotInProformaBales: "0",
    customerName: "Atlas Traders",
    containerNumber: null,
    proformaName: null,
    destination: null,
    containerNotes: null,
    bookingInfo: null,
    agentName: null,
    isHidden: false,
    ...overrides,
  };
}

export const ATLAS: Customer = { id: 3, legalName: "Atlas Traders", balance: 0, balanceSide: "Dr" };
export const BETA: Customer = { id: 4, legalName: "Beta Mills", balance: 0, balanceSide: "Dr" };

/** Two Atlas loadings (one under target, one over) and one Beta loading, plus a verified and a finalized one. */
export const ORDERS: CustomerOrder[] = [
  order({
    id: 101,
    totalQtyBales: 300,
    totalWeightKg: "13500",
    grandTotal: "15000",
    proformaExpectedBales: "500",
    proformaName: "PF-ATLAS-1",
    containerNumber: "MSCU1234567",
    loadingStartedAt: "2026-08-20T10:00:00",
  }),
  order({
    id: 102,
    totalQtyBales: 520,
    totalWeightKg: "23400.5",
    grandTotal: "26000",
    proformaExpectedBales: "500",
    freightAmount: "1200",
    otherChargesTotal: "300.5",
    destination: "Kolwezi",
    loadingStartedAt: "2026-08-22T10:00:00",
  }),
  order({
    id: 103,
    customerId: 4,
    customerName: "Beta Mills",
    totalQtyBales: 460,
    totalWeightKg: "20000",
    grandTotal: "18400",
    proformaExpectedBales: "460",
    loadingStartedAt: "2026-08-25T10:00:00",
  }),
  order({
    id: 104,
    customerId: 4,
    customerName: "Beta Mills",
    status: "PENDING_VERIFICATION",
    totalQtyBales: 100,
    totalWeightKg: "4500",
    grandTotal: "5000",
    verifiedAt: "2026-09-01T12:00:00Z",
  }),
  order({
    id: 105,
    status: "FINALIZED",
    invoiceNumber: "INV-105",
    totalQtyBales: 200,
    totalWeightKg: "9000",
    grandTotal: "10000.25",
    finalizedAt: "2026-09-05T12:00:00",
  }),
];

export interface OpenInvoicesOptions extends Omit<RenderPageOptions, "api"> {
  orders?: CustomerOrder[] | ((api: FakeApi) => void);
  api?: (api: FakeApi) => void;
}

export function openInvoices(options: OpenInvoicesOptions = {}) {
  const { orders = ORDERS, api, ...rest } = options;
  return renderPage(<FactoryInvoices />, {
    company: { id: 1, companyType: "factory" },
    appMode: "factory",
    axe: LIST_AXE,
    ...rest,
    api: (fake) => {
      fake.get("/api/factory/customers", [ATLAS, BETA]);
      fake.get("/api/factory/loading-agents", ["Swift Agents"]);
      if (typeof orders === "function") orders(fake);
      else fake.get("/api/factory/customer-orders", orders);
      api?.(fake);
    },
  });
}

export const row = (id: number) => screen.getByTestId(`row-order-${id}`);
