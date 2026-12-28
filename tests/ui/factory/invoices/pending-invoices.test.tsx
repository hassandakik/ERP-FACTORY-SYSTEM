/**
 * Factory Pending & Finalized Invoices list: status filters with counts, the
 * summary bar, row navigation, exports through the file writer, delete with one
 * exact request, and its load states.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import FactoryPendingInvoices from "@/pages/factory/pending-invoices/FactoryPendingInvoices";
import type { CustomerOrder } from "@/pages/factory/factoryinvoices/types";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE, serveFile } from "./factoryTestKit";
import { order } from "./invoiceListPage";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);

beforeEach(() => downloads.downloadBlob.mockReset());

const ORDERS: CustomerOrder[] = [
  order({ id: 201, status: "PENDING_VERIFICATION", totalQtyBales: 120, grandTotal: "6000.5", proformaName: "PF-9" }),
  order({ id: 202, status: "VERIFIED", customerName: "Beta Mills", containerNumber: "TCLU1", grandTotal: "4000" }),
  order({ id: 203, status: "FINALIZED", invoiceNumber: "INV-203", grandTotal: "12500", containerNotes: "Seal 9" }),
];

function openPending(options: RenderPageOptions & { orders?: CustomerOrder[] } = {}) {
  const { orders = ORDERS, api, ...rest } = options;
  return renderPage(<FactoryPendingInvoices />, {
    company: { id: 1, companyType: "factory" },
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get("/api/factory/customer-orders", ({ query }) => orders.filter((o) => o.status === query.get("status")));
      api?.(fake);
    },
  });
}

describe("Factory pending invoices", () => {
  it("lists pending and verified invoices with counts, totals and a summary", async () => {
    openPending();
    expect(await screen.findByTestId("row-order-201")).toBeInTheDocument();
    expect(screen.getByTestId("button-filter-pending_verified")).toHaveTextContent("Pending + Verified (2)");
    expect(screen.getByTestId("button-filter-finalized")).toHaveTextContent("Finalized (1)");
    expect(screen.getByTestId("button-filter-all")).toHaveTextContent("All (3)");
    expect(screen.queryByTestId("row-order-203")).toBeNull();
    expect(screen.getByTestId("text-status-201")).toHaveTextContent("Pending");
    expect(screen.getByTestId("text-grand-total-201")).toHaveTextContent("6,000.5");
    expect(screen.getByTestId("text-proforma-201")).toHaveTextContent("PF-9");
    expect(screen.getByTestId("text-container-202")).toHaveTextContent("TCLU1");
    expect(screen.getByText("Pending Verification")).toBeInTheDocument();
    // Without proof that every invoice was sent, no total is shown.
    expect(document.querySelector("tfoot")).toBeNull();
  });

  it("switches between finalized and all invoices", async () => {
    const page = openPending();
    await screen.findByTestId("row-order-201");
    await page.user.click(screen.getByTestId("button-filter-finalized"));
    expect(screen.getByTestId("text-order-number-203")).toHaveTextContent("INV-203");
    expect(screen.getByTestId("text-notes-203")).toHaveTextContent("Seal 9");
    expect(screen.queryByTestId("row-order-201")).toBeNull();
    await page.user.click(screen.getByTestId("button-filter-all"));
    expect(screen.getAllByTestId(/^row-order-\d+$/)).toHaveLength(3);
  });

  it("opens an invoice for review by click, keyboard or the review button", async () => {
    const page = openPending();
    await page.user.click(await screen.findByTestId("text-customer-name-201"));
    expect(page.path()).toBe("/factory/sales/pending-invoices/201/verify");
    screen.getByTestId("row-order-202").focus();
    await page.user.keyboard("{Enter}");
    expect(page.path()).toBe("/factory/sales/pending-invoices/202/verify");
    await page.user.click(screen.getByRole("button", { name: "Review invoice 201" }));
    expect(page.path()).toBe("/factory/sales/pending-invoices/201/verify");
  });

  it("opens the focused row with Space, and leaves other keys and the row's buttons alone", async () => {
    const page = openPending();
    const row = await screen.findByTestId("row-order-202");
    const start = page.path();
    row.focus();
    await page.user.keyboard("a");
    expect(page.path()).toBe(start);
    screen.getByRole("button", { name: "Delete invoice 202" }).focus();
    await page.user.keyboard("{Enter}");
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(page.path()).toBe(start);
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    row.focus();
    await page.user.keyboard(" ");
    expect(page.path()).toBe("/factory/sales/pending-invoices/202/verify");
  });

  it("exports Excel and the admin loading-status sheet through the file writer", async () => {
    const page = openPending();
    const sheet = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    serveFile(page.api, "/api/factory/customer-orders/201/export/excel", "PK\u0003\u0004 a", sheet);
    serveFile(page.api, "/api/factory/customer-orders/201/loading-status-export", "PK\u0003\u0004 b", sheet);
    await page.user.click(await screen.findByRole("button", { name: "Export Excel for invoice 201" }));
    await page.user.click(screen.getByRole("button", { name: "Export Excel (Loading Status) for invoice 201" }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(2));
    const names = downloads.downloadBlob.mock.calls.map(([, name]) => name);
    expect(names[0]).toMatch(/^invoice-201.*\.xlsx$/);
    expect(names[1]).toMatch(/^loading-status-201.*\.xlsx$/);
  });

  it("opens the PDF in a new tab and reports a failed export", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openPending({
      api: (api) => api.get("/api/factory/customer-orders/:id/export/excel", respond(500, { message: "down" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Export PDF for invoice 202" }));
    expect(open).toHaveBeenCalledWith("/api/factory/customer-orders/202/export-pdf", "_blank");
    await page.user.click(screen.getByRole("button", { name: "Export Excel for invoice 202" }));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(downloads.downloadBlob).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("deletes an invoice after confirmation and explains a refusal", async () => {
    let reply = respond(409, { message: "Invoice has payments" });
    const page = openPending({ api: (api) => api.delete("/api/factory/customer-orders/:id", () => reply) });
    await page.user.click(await screen.findByRole("button", { name: "Delete invoice 202" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("This will permanently delete invoice #202 for Beta Mills.");
    await page.user.click(within(confirm).getByTestId("button-confirm-delete-202"));
    expect(await screen.findByText("Delete failed")).toBeInTheDocument();

    // The confirmation stays open, so the user can try again.
    reply = respond(200, { success: true });
    await page.user.click(within(screen.getByRole("alertdialog")).getByTestId("button-confirm-delete-202"));
    expect(await screen.findByText("Invoice deleted successfully.")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "DELETE", path: "/api/factory/customer-orders/202", body: undefined },
      { method: "DELETE", path: "/api/factory/customer-orders/202", body: undefined },
    ]);
  });

  it("offers column filters and a total bar once every status list is confirmed complete", async () => {
    openPending({
      api: (api) =>
        api.get("/api/factory/customer-orders", ({ query }) => {
          const rows = ORDERS.filter((o) => o.status === query.get("status"));
          return respond(200, rows, { "X-Total-Count": String(rows.length), "X-Page-Size": "500", "X-Page": "1" });
        }),
    });
    expect(await screen.findByRole("toolbar", { name: /column filters/i })).toBeInTheDocument();
    expect(document.querySelector("tfoot")).toHaveTextContent("10,000.5");
    expect(screen.getByRole("button", { name: "Delete invoice 202" })).toBeInTheDocument();
  });

  it("hides the loading-status export from non-admins", async () => {
    openPending({
      factoryAccess: {
        fullAccess: false,
        hasFactoryAccess: true,
        hiddenCostFields: [],
        hideAllCosts: false,
        companyId: 1,
        pageKeys: [],
      },
    });
    await screen.findByTestId("row-order-201");
    expect(screen.queryByTestId("button-loading-status-201")).toBeNull();
  });

  it("says when there are no invoices", async () => {
    openPending({ orders: [] });
    expect(await screen.findByTestId("text-no-orders")).toHaveTextContent("No invoices found");
  });

  it("explains a failed load and retries every status", async () => {
    let fail = true;
    const page = openPending({
      api: (api) =>
        api.get("/api/factory/customer-orders", ({ query }) =>
          fail ? respond(500, {}) : ORDERS.filter((o) => o.status === query.get("status"))
        ),
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Invoices could not be loaded");
    fail = false;
    await page.user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-order-201")).toBeInTheDocument();
  });
});
