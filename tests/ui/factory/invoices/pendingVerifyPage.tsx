/**
 * Fixtures and helpers for the Factory pending-invoice verification page
 * (proforma vs loaded, container info, charges, finalize).
 */
import React from "react";
import { screen } from "@testing-library/react";
import FactoryPendingInvoiceVerify from "@/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerify";
import type { OrderDetail, VerificationSummary } from "@/pages/factory/factorypendinginvoiceverify/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { FACTORY_AXE } from "./factoryTestKit";

export const ORDER = "/api/factory/customer-orders/88";

export function orderDetail(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: 88,
    customerId: 3,
    companyId: 1,
    orderDate: "2026-11-20",
    status: "VERIFIED",
    subtotalBales: "2240",
    freightAmount: "1200",
    otherChargesTotal: "0",
    grandTotal: "3440",
    totalQtyBales: 20,
    proformaIdUsed: 12,
    charges: [{ id: 61, name: "Freight", amount: "1200.00", chargeType: "FREIGHT", ledgerAccountId: 9 }],
    containerNumber: "MSCU7654321",
    shippingCompany: "MSC",
    containerNotes: "",
    bookingInfo: "BK-55",
    destination: "Lubumbashi",
    ...overrides,
  };
}

/**
 * A1 is 2 over its 10, B2 3 under its 8 (3 in stock at 45 kg), C3 entirely
 * missing (4, no stock: global 45 kg average), D4 loaded without being asked
 * for and unpriced, E5 matches.
 */
export function verification(overrides: Partial<VerificationSummary> = {}): VerificationSummary {
  return {
    order: { ...orderDetail(), charges: [] },
    proformaLines: [
      { articleCode: "C3", productName: "Mens Shirts", expectedQty: 4, pricePerBale: "90", stockQty: 0 },
      { articleCode: "B2", productName: "Kids Cotton", expectedQty: 8, pricePerBale: "0", stockQty: 4 },
      { articleCode: "A1", productName: "Ladies Mix", expectedQty: 10, pricePerBale: "120", stockQty: 3 },
      { articleCode: "E5", productName: "Shoes", expectedQty: 2, pricePerBale: "150", stockQty: 0 },
    ],
    loadedItems: [
      {
        articleCode: "A1",
        productName: "Ladies Mix",
        qty: 12,
        totalWeight: 540,
        totalPrice: 1440,
        pricePerBale: "120",
        stockQty: 3,
      },
      {
        articleCode: "B2",
        productName: "Kids Cotton",
        qty: 5,
        totalWeight: 200,
        totalPrice: 0,
        pricePerBale: "0",
        stockQty: 4,
        pricingMode: "per_kg",
        pricePerKg: 2.5,
      },
      {
        articleCode: "D4",
        productName: "Extra Item",
        qty: 1,
        totalWeight: 70,
        totalPrice: 0,
        pricePerBale: "0",
        stockQty: 0,
      },
      {
        articleCode: "E5",
        productName: "Shoes",
        qty: 2,
        totalWeight: 90,
        totalPrice: 300,
        pricePerBale: "150",
        stockQty: 0,
      },
    ],
    comparison: [
      {
        articleCode: "A1",
        productName: "Ladies Mix",
        loadedQty: 12,
        expectedQty: 10,
        diff: 2,
        totalWeight: 540,
        totalPrice: 1440,
        pricePerBale: "120",
        inProforma: true,
        status: "OVER_LOADED",
        stockQty: 3,
        stockTotalWeight: 150,
      },
      {
        articleCode: "B2",
        productName: "Kids Cotton",
        loadedQty: 5,
        expectedQty: 8,
        diff: -3,
        totalWeight: 200,
        totalPrice: 0,
        pricePerBale: "0",
        inProforma: true,
        status: "UNDER_LOADED",
        stockQty: 4,
        stockTotalWeight: 180,
      },
      {
        articleCode: "C3",
        productName: "Mens Shirts",
        loadedQty: 0,
        expectedQty: 4,
        diff: -4,
        totalWeight: 0,
        totalPrice: 0,
        pricePerBale: "90",
        inProforma: true,
        status: "MISSING_FROM_LOADED",
      },
      {
        articleCode: "D4",
        productName: "Extra Item",
        loadedQty: 1,
        expectedQty: 0,
        diff: 1,
        totalWeight: 70,
        totalPrice: 0,
        pricePerBale: "0",
        inProforma: false,
        status: "LOADED_NOT_IN_PROFORMA",
        stockQty: 2,
      },
      {
        articleCode: "E5",
        productName: "Shoes",
        loadedQty: 2,
        expectedQty: 2,
        diff: 0,
        totalWeight: 90,
        totalPrice: 300,
        pricePerBale: "150",
        inProforma: true,
        status: "MATCH",
      },
    ],
    totalLoadedBales: 20,
    totalLoadedWeight: 900,
    dataSource: "bale_rows",
    ...overrides,
  };
}

export const ACCOUNTS = [
  { id: 9, name: "Freight Income", code: "4100", accountType: "income" },
  { id: 10, name: "Handling Income", code: "4200", accountType: "income" },
];

export interface OpenVerifyOptions extends Omit<RenderPageOptions, "api"> {
  order?: OrderDetail;
  summary?: VerificationSummary;
  api?: (api: FakeApi) => void;
}

export function openVerify(options: OpenVerifyOptions = {}): RenderedPage {
  const { order = orderDetail(), summary = verification(), api, ...rest } = options;
  return renderPage(<FactoryPendingInvoiceVerify />, {
    company: { id: 1, companyType: "factory" },
    appMode: "factory",
    route: "/factory/sales/pending-invoices/88/verify",
    path: "/factory/sales/pending-invoices/:id/verify",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake
        .get(ORDER, order)
        .get(`${ORDER}/verification-summary`, summary)
        .get("/api/ledger-accounts", ACCOUNTS)
        .get(`${ORDER}/container-extra-items`, []);
      api?.(fake);
    },
  });
}

export async function verifyAction(page: RenderedPage, testId: string): Promise<void> {
  await page.user.click(await screen.findByTestId("button-verification-actions"));
  await page.user.click(await screen.findByTestId(testId));
}
