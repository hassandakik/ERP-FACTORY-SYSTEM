/**
 * Fixtures and helpers for Factory Invoice Create (POS-style bale invoice).
 */
import React from "react";
import { screen } from "@testing-library/react";
import FactoryInvoiceCreate from "@/pages/factory/invoice-create/FactoryInvoiceCreate";
import type { OrderBale, OrderDetail } from "@/pages/factory/invoice-create/FactoryInvoiceCreateTypes";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { FACTORY_AXE } from "./factoryTestKit";

export const TODAY = new Date().toLocaleDateString("en-CA");

export const PROFORMA = {
  id: 12,
  customerId: 3,
  name: "PF-12 Atlas",
  isActive: true,
  lines: [
    { id: 1, articleCode: "A1", productName: "Ladies Mix", pricePerBale: "120" },
    {
      id: 2,
      articleCode: "K9",
      productName: "Kids Cotton",
      pricePerBale: "0",
      pricingMode: "per_kg",
      pricePerKg: "2.5",
    },
  ],
};

export function bale(
  id: number,
  articleCode: string,
  weight: string,
  totalPrice: string,
  pricePerBale = totalPrice
): OrderBale {
  return {
    id,
    baleId: 1000 + id,
    referenceNumber: `REF-${id}`,
    articleCode,
    productName: articleCode === "A1" ? "Ladies Mix" : "Kids Cotton",
    weight,
    pricePerBale,
    totalPrice,
  };
}

export function draft(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: 55,
    customerId: 3,
    companyId: 1,
    orderDate: "2026-11-30T00:00:00.000Z",
    status: "DRAFT",
    subtotalBales: "0",
    freightAmount: "0",
    otherChargesTotal: "0",
    grandTotal: "0",
    totalQtyBales: 0,
    bales: [],
    charges: [],
    ...overrides,
  };
}

/** A draft with two Ladies Mix bales, one per-kg Kids Cotton bale, freight and one other charge. */
export const FILLED = draft({
  bales: [bale(1, "A1", "45", "120"), bale(2, "A1", "46.5", "120"), bale(3, "K9", "50", "125", "0")],
  charges: [
    { id: 31, name: "Freight", amount: "300", chargeType: "FREIGHT", voucherId: 9 },
    { id: 32, name: "Clearance", amount: "45.5", chargeType: "OTHER", voucherId: null, ledgerAccountId: 40 },
  ],
});

export interface OpenCreateOptions extends Omit<RenderPageOptions, "api"> {
  detail?: OrderDetail;
  api?: (api: FakeApi) => void;
}

export function openCreate(options: OpenCreateOptions = {}): RenderedPage {
  const { detail = draft(), api, ...rest } = options;
  return renderPage(<FactoryInvoiceCreate />, {
    company: { id: 1, companyType: "factory" },
    appMode: "factory",
    route: "/factory/sales/new",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake
        .get("/api/factory/customers", [
          { id: 3, legalName: "Atlas Traders", balance: 0, balanceSide: "Dr" },
          { id: 4, legalName: "Beta Mills", balance: 0, balanceSide: "Dr" },
        ])
        .get("/api/locations", [{ id: 7, name: "Main Yard" }])
        .get("/api/ledger-accounts", [
          { id: 40, name: "Clearance Income", code: "4100" },
          { id: 41, name: "Freight Recovery", code: "4200" },
        ])
        .get("/api/factory/customer-proformas", ({ query }) =>
          query.get("customerId") === "3" ? [{ ...PROFORMA, lines: undefined, lineCount: 2 }] : []
        )
        .get("/api/factory/customer-proformas/12", PROFORMA)
        .post("/api/factory/customer-orders", { id: 55 })
        .get("/api/factory/customer-orders/55", detail);
      api?.(fake);
    },
  });
}

export async function chooseCustomer(page: RenderedPage, name: string): Promise<void> {
  await page.user.click(await screen.findByTestId("select-customer"));
  await page.user.click(await screen.findByRole("option", { name }));
}

export async function chooseLocation(page: RenderedPage): Promise<void> {
  await page.user.click(screen.getByTestId("select-location"));
  await page.user.click(await screen.findByRole("option", { name: "Main Yard" }));
}

/** Start a draft for Atlas at Main Yard: the page creates the draft order itself. */
export async function startDraft(page: RenderedPage): Promise<void> {
  await chooseCustomer(page, "Atlas Traders");
  await screen.findByTestId("badge-draft-order");
  await chooseLocation(page);
}
