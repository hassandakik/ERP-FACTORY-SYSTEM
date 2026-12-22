/** Mount Finalized Sale Returns with its invoice, customer and history endpoints. */
import React from "react";
import FactoryFinalizedSaleReturns from "@/pages/factory/others/FactoryFinalizedSaleReturns";
import type { Preview, PreviewRow } from "@/pages/factory/others/FinalizedSaleReturnImportHelpers";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const RETURNS = "/api/factory/finalized-sale-returns";

export const CUSTOMERS = [
  { id: 5, legalName: "Acme Traders" },
  { id: 6, legalName: "Beta Imports" },
];

export function matched(
  reference: string,
  baleId: number,
  orderId: number,
  extra: Partial<PreviewRow> = {}
): PreviewRow {
  return {
    reference,
    status: "matched",
    message: null,
    baleId,
    orderId,
    invoiceNumber: orderId === 40 ? "INV-40" : "INV-41",
    containerNumber: orderId === 40 ? "MSKU 1" : null,
    customerName: "Acme Traders",
    grandTotal: orderId === 40 ? "9000.00" : "1500.00",
    articleCode: "LT-1",
    productName: "Ladies Tops",
    ...extra,
  };
}

export function preview(rows: PreviewRow[], customerId = 5): Preview {
  const issues = rows.filter((row) => row.status !== "matched").length;
  return { customerId, customerName: "Acme Traders", rows, matched: rows.length - issues, issues, note: "" };
}

export function openReturns(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<FactoryFinalizedSaleReturns />, {
    route: "/factory/invoicing?tab=returns",
    appMode: "factory",
    confirmHost: true,
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get(RETURNS + "/customers", CUSTOMERS);
      api.get(RETURNS + "/orders", []);
      api.get(RETURNS + "/history", []);
      options.api?.(api);
    },
  });
}
