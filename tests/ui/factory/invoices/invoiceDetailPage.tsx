/**
 * Fixtures and helpers for the Factory invoice detail page (with its bilingual export bar).
 */
import React from "react";
import { screen } from "@testing-library/react";
import { ConfirmHost } from "@/components/ConfirmHost";
import FactoryInvoiceDetailBilingual from "@/pages/factory/invoice-detail-bilingual/FactoryInvoiceDetailBilingual";
import type { OrderDetail } from "@/pages/factory/factoryinvoicedetail/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { FACTORY_AXE } from "./factoryTestKit";

export const ORDER_URL = "/api/factory/customer-orders/77";

export function invoice(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: 77,
    companyId: 1,
    customerId: 3,
    orderDate: "2026-08-20",
    status: "FINALIZED",
    invoiceNumber: "INV-77",
    subtotalBales: "250",
    freightAmount: "30",
    otherChargesTotal: "20.5",
    grandTotal: "300.5",
    totalQtyBales: 5,
    customerName: "Atlas Traders",
    customerCode: "CUS-3",
    containerNumber: "MSCU-77",
    shippingCompany: "Test Shipping",
    destination: "Kolwezi",
    dispatchBatchId: null,
    lines: [
      {
        articleCode: "BAL-B",
        baleName: "Beta Bale",
        qty: 3,
        weightPerBale: 45,
        totalWeight: 135,
        pricePerBale: 43.3333,
        totalPrice: 130,
      },
      {
        articleCode: "BAL-A",
        baleName: "Alpha Bale",
        qty: 2,
        weightPerBale: 50.25,
        totalWeight: 100.5,
        pricePerBale: 60,
        totalPrice: 120,
      },
    ],
    bales: [
      {
        id: 501,
        baleId: 1,
        baleReference: "R-200",
        locationId: 1,
        weight: 50,
        articleCode: "BAL-A",
        baleName: "Alpha Bale",
        priceUsed: 60,
      },
      {
        id: 502,
        baleId: 2,
        baleReference: "R-100",
        locationId: 1,
        weight: 50.5,
        articleCode: "BAL-A",
        baleName: "Alpha Bale",
        priceUsed: 60,
      },
    ],
    charges: [
      { id: 11, name: "Ocean Freight", amount: "30", chargeType: "FREIGHT", ledgerAccountId: 9, voucherId: 101 },
      { id: 12, name: "Clearance", amount: "20.5", chargeType: "CLEARANCE" },
    ],
    ...overrides,
  };
}

export const LEDGERS = [
  { id: 9, name: "Freight Expense", code: "5100" },
  { id: 10, name: "Clearance Expense", code: "5200" },
];

export interface OpenDetailOptions extends Omit<RenderPageOptions, "api"> {
  order?: OrderDetail | null;
  api?: (api: FakeApi) => void;
}

export function openDetail(options: OpenDetailOptions = {}): RenderedPage {
  const { order = invoice(), api, route = "/factory/sales/invoices/77", ...rest } = options;
  return renderPage(
    <>
      <FactoryInvoiceDetailBilingual />
      <ConfirmHost />
    </>,
    {
      company: { id: 1, companyType: "factory" },
      appMode: "factory",
      route,
      axe: FACTORY_AXE,
      ...rest,
      api: (fake) => {
        fake.get(ORDER_URL, order === null ? { message: "Not found" } : order);
        fake.get("/api/ledger-accounts", LEDGERS);
        api?.(fake);
      },
    }
  );
}

export async function openActions(page: RenderedPage): Promise<void> {
  await page.user.click(await screen.findByTestId("button-actions-menu"));
}

export async function chooseAction(page: RenderedPage, testId: string): Promise<void> {
  await openActions(page);
  await page.user.click(await screen.findByTestId(testId));
}
