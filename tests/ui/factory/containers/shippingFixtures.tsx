/** Fixtures and the mount helper for the Factory shipping containers board. */
import React from "react";
import { vi } from "vitest";
import FactoryShippingContainers from "@/pages/factory/dailyproductionreport/FactoryShippingContainers";
import type { ShippingRow } from "@/pages/factory/factoryshippingcontainers/types";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";

export const LIST = "/api/factory/shipping-container-rows";

export function shippingRow(overrides: Partial<ShippingRow> & { id: number; invoiceNumber: string }): ShippingRow {
  return {
    companyId: 1,
    customerOrderId: 500 + overrides.id,
    orderDate: "2026-11-01",
    eta: null,
    containerArrivedDate: null,
    note: null,
    anything: null,
    ciNumber: null,
    isDone: false,
    doneAt: null,
    doneBy: null,
    whatsappSentAt: null,
    createdAt: "2026-11-01T08:00:00.000Z",
    customerId: 40,
    clientName: null,
    customerPhone: null,
    status: "LOADING",
    loadingDate: null,
    finalizedDate: null,
    containerNumber: null,
    shippingCompany: null,
    destination: null,
    documentCount: 0,
    shippingInvoiceFileUrl: null,
    shippingInvoiceOriginalName: null,
    shippingInvoiceFileType: null,
    trackingLink: null,
    grandTotal: null,
    ...overrides,
  };
}

/** Loading, overdue, no documents. */
export const LOADING_ROW = shippingRow({
  id: 1,
  invoiceNumber: "INV-101",
  clientName: "Kasama Traders",
  containerNumber: "MSKU-101",
  destination: "Lusaka",
  shippingCompany: "Maersk",
  eta: "2020-01-10",
  grandTotal: "12500.25",
  orderDate: "2026-11-20",
});
/** Pending verification (shown as Verified), arrived, two documents, no container yet. */
export const VERIFY_ROW = shippingRow({
  id: 2,
  invoiceNumber: "INV-102",
  clientName: "Ndola Mart",
  destination: "Ndola",
  shippingCompany: "MSC",
  containerArrivedDate: "2026-11-28",
  status: "PENDING_VERIFICATION",
  documentCount: 2,
  grandTotal: "8000",
  orderDate: "2026-11-25",
});
/** Finalized; its ETA comes from container tracking. */
export const FINAL_ROW = shippingRow({
  id: 3,
  invoiceNumber: "INV-103",
  clientName: "Kasama Traders",
  containerNumber: "TGHU-103",
  destination: "Lusaka",
  shippingCompany: "Maersk",
  eta: "2099-01-01",
  status: "FINALIZED",
  finalizedDate: "2026-11-30",
  documentCount: 1,
  orderDate: "2026-10-05",
});
export const DONE_ROW = shippingRow({
  id: 9,
  invoiceNumber: "INV-090",
  clientName: "Chipata Stores",
  containerNumber: "OOLU-090",
  destination: "Chipata",
  isDone: true,
  doneAt: "2026-11-15T09:00:00.000Z",
  doneBy: "tester",
  whatsappSentAt: "2026-11-14T09:00:00.000Z",
  status: "FINALIZED",
});

export const ACTIVE_ROWS = [FINAL_ROW, LOADING_ROW, VERIFY_ROW];

export interface ShippingOptions extends RenderPageOptions {
  rows?: ShippingRow[];
  done?: ShippingRow[];
  doneHeaders?: Record<string, string>;
}

export function openShipping(options: ShippingOptions = {}): RenderedPage {
  const { rows = ACTIVE_ROWS, done = [DONE_ROW], doneHeaders, ...rest } = options;
  // The board syncs at most every five minutes per company; start each test fresh.
  window.localStorage.clear();
  vi.spyOn(window, "open").mockImplementation(() => null);
  return renderPage(<FactoryShippingContainers />, {
    appMode: "factory",
    route: "/factory/production-report",
    ...rest,
    api: (api: FakeApi) => {
      api.get(LIST, ({ query }) => (query.get("isDone") === "true" ? respond(200, done, doneHeaders) : rows));
      api.post(`${LIST}/sync`, { created: 0 });
      api.get("/api/factory/invoice-container-tracking", [
        { containerNumber: " tghu-103 ", eta: "2099-02-01", grandTotal: null },
        { containerNumber: null, eta: null, grandTotal: null },
      ]);
      api.get("/api/factory/scheduled-containers", []);
      api.get("/api/factory/shipping-availability", []);
      rest.api?.(api);
    },
  });
}
