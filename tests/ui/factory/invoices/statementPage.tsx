/**
 * Fixtures and page helpers for a Factory customer's statement / price list.
 */
import React from "react";
import { ConfirmHost } from "@/components/ConfirmHost";
import FactoryCustomerStatement from "@/pages/factory/factorycustomerstatement/FactoryCustomerStatement";
import type {
  BalanceEntry,
  PriceListEntry,
  StatementData,
} from "@/pages/factory/factorycustomerstatement/statementHelpers";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { FACTORY_AXE } from "./factoryTestKit";

export const STATEMENT_URL = "/api/factory/customers/42/statement";
export const PRICES = "/api/factory/customer-price-lists/:id";

function entry(overrides: Partial<BalanceEntry> & Pick<BalanceEntry, "id" | "transactionDate">): BalanceEntry {
  return {
    transactionType: "INVOICE",
    description: null,
    referenceType: null,
    referenceId: null,
    debitAmount: "0",
    creditAmount: "0",
    balance: "0",
    currency: "USD",
    containerNumber: null,
    destination: null,
    totalQtyBales: null,
    totalWeightKg: null,
    runningBalance: 0,
    runningBalanceSide: "Dr",
    rowNote: null,
    ...overrides,
  };
}

/** Two invoices and two receipts; the running balance swings to credit and back. */
export function statement(overrides: Partial<StatementData> = {}): StatementData {
  return {
    customer: {
      id: 42,
      code: "C042",
      legalName: "Atlas Traders",
      phone: "+260 977 111",
      openingBalance: null,
      openingBalanceSide: null,
      active: true,
      statementNote: "Pay by the 30th",
    },
    invoices: [{ id: 77 }, { id: 78 }],
    balanceHistory: [
      entry({
        id: 1,
        transactionDate: "2026-07-01",
        referenceType: "INVOICE",
        referenceId: 77,
        debitAmount: "12000.50",
        containerNumber: "MSCU1234567",
        destination: "Lubumbashi",
        totalQtyBales: 240,
        totalWeightKg: 10800.5,
        runningBalance: 12000.5,
        rowNote: "First load",
      }),
      entry({
        id: 2,
        transactionDate: "2026-07-15",
        transactionType: "PAYMENT",
        creditAmount: "5000",
        runningBalance: 7000.5,
      }),
      entry({
        id: "ve-3",
        transactionDate: "2026-08-02",
        transactionType: "RECEIPT",
        creditAmount: "9000",
        runningBalance: -1999.5,
        runningBalanceSide: "Cr",
      }),
      entry({
        id: 4,
        transactionDate: "2026-08-20",
        referenceType: "INVOICE",
        referenceId: 78,
        debitAmount: "3000",
        destination: "Kolwezi",
        totalQtyBales: 60,
        totalWeightKg: 2700,
        runningBalance: 1000.5,
      }),
    ],
    currentBalance: 1000.5,
    currentBalanceSide: "Dr",
    openingBalance: 0,
    openingBalanceSide: "Dr",
    ...overrides,
  };
}

export const LSHI_PRICES: PriceListEntry[] = [
  { article_code: "A1", item_name: "Alpha Bale", price_per_bale: "120.00", updated_at: "2026-08-01T10:00:00Z" },
  { article_code: "B2", item_name: "", price_per_bale: "95.50", updated_at: "" },
];

export interface OpenStatementOptions extends Omit<RenderPageOptions, "api"> {
  data?: StatementData | ((api: FakeApi) => void);
  api?: (api: FakeApi) => void;
}

export function openStatement(options: OpenStatementOptions = {}) {
  const { data = statement(), api, ...rest } = options;
  return renderPage(
    <>
      <FactoryCustomerStatement />
      <ConfirmHost />
    </>,
    {
      company: { id: 1, companyType: "factory" },
      appMode: "factory",
      route: "/factory/customers/42",
      path: "/factory/customers/:id",
      axe: FACTORY_AXE,
      ...rest,
      api: (fake) => {
        if (typeof data === "function") data(fake);
        else fake.get(STATEMENT_URL, data);
        fake.get("/api/factory/customer-price-lists/:id/destinations", ["L'SHI", "MALI"]);
        fake.get(PRICES, ({ query }) => (query.get("destination") === "L'SHI" ? LSHI_PRICES : []));
        api?.(fake);
      },
    }
  );
}

/** Writes with their full URL, for requests whose scope is in the query string. */
export const writeUrls = (page: RenderedPage) =>
  page.api.calls
    .filter((call) => call.method !== "GET")
    .map((call) => ({ method: call.method, url: call.url, body: call.body }));
