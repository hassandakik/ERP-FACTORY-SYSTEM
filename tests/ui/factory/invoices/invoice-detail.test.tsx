/**
 * Factory invoice detail: lines sorted by bale name with their weights and
 * prices, the admin money totals, the screen each status leads to, and what
 * View Only and non-admin users see. Lives next to the older mocked
 * factory-invoice-detail-behavior test, which covers the revert dialog wording.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { ORDER_URL, chooseAction, invoice, openActions, openDetail } from "./invoiceDetailPage";

describe("Factory invoice detail", () => {
  it("lists lines by bale name with their weights, prices and the invoice totals", async () => {
    openDetail();
    expect(await screen.findByTestId("text-invoice-number")).toHaveTextContent("INV-77");
    expect(screen.getByTestId("text-order-date")).toHaveTextContent("20/08/2026");
    expect(screen.getByTestId("text-bale-name-0")).toHaveTextContent("Alpha Bale");
    expect(screen.getByTestId("text-weight-per-bale-0")).toHaveTextContent("50.25");
    expect(screen.getByTestId("text-total-weight-0")).toHaveTextContent("100.5");
    expect(screen.getByTestId("text-price-per-bale-1")).toHaveTextContent("43.3333");
    expect(screen.getByTestId("text-total-price-1")).toHaveTextContent("130");
    expect(screen.getByRole("columnheader", { name: /Price\/Bale/ })).toBeInTheDocument();

    expect(screen.getByTestId("text-subtotal")).toHaveTextContent("250");
    expect(screen.getByTestId("text-total-charges")).toHaveTextContent("50.5");
    expect(screen.getByTestId("text-grand-total")).toHaveTextContent("300.5");
    expect(screen.getByTestId("text-total-bales-qty")).toHaveTextContent("5");
    expect(screen.getByTestId("text-total-weight-kg")).toHaveTextContent("235.5 kg");
    expect(screen.getByText("No ledger account — not posted")).toBeInTheDocument();
    expect(screen.getByText("Freight Expense")).toBeInTheDocument();
  });

  it("shows per-kg lines at their effective rate per kg", async () => {
    openDetail({
      order: invoice({
        lines: [
          {
            articleCode: "KG-1",
            baleName: "Kilo Bale",
            qty: 2,
            weightPerBale: 40,
            totalWeight: 80,
            pricePerBale: 0,
            totalPrice: 200,
            pricingMode: "per_kg",
            pricePerKg: 2.4,
          },
        ],
      }),
    });
    expect(await screen.findByTestId("text-price-per-bale-0")).toHaveTextContent("2.5");
    expect(screen.getByRole("columnheader", { name: "Price/KG" })).toBeInTheDocument();
    expect(screen.queryByTestId("button-edit-price-0")).toBeNull();
  });

  it("shows only the bale total in the no-charges view", async () => {
    // The page reads this view from the browser address, as analytics links open it.
    window.history.replaceState(null, "", "/factory/sales/invoices/77?view=no-charges");
    try {
      openDetail();
      expect(await screen.findByTestId("text-no-charges-total")).toHaveTextContent("250");
      expect(screen.queryByTestId("text-charges-header")).toBeNull();
      expect(screen.queryByTestId("text-grand-total")).toBeNull();
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("says when the invoice cannot be found and leads back to the list", async () => {
    const page = openDetail({ api: (api) => api.get(ORDER_URL, respond(404, { message: "Order not found" })) });
    expect(await screen.findByTestId("text-not-found")).toHaveTextContent("Invoice not found");
    await page.user.click(screen.getByTestId("button-back-to-list"));
    expect(page.path()).toBe("/factory/invoicing?tab=invoices");
  });

  it("hides prices, charges and totals from users without full factory access", async () => {
    openDetail({
      factoryAccess: {
        fullAccess: false,
        hasFactoryAccess: true,
        hiddenCostFields: [],
        hideAllCosts: false,
        companyId: 1,
        pageKeys: [],
      },
    });
    expect(await screen.findByTestId("text-qty-0")).toHaveTextContent("2");
    expect(screen.queryByRole("columnheader", { name: /Price/ })).toBeNull();
    expect(screen.queryByTestId("text-charges-header")).toBeNull();
    expect(screen.queryByTestId("text-grand-total")).toBeNull();
    expect(screen.getByTestId("text-total-weight-kg")).toHaveTextContent("235.5 kg");
  });

  it("gives View Only users a read-only invoice", async () => {
    const page = openDetail({ role: "View Only" });
    await screen.findByTestId("text-invoice-number");
    expect(screen.queryByTestId("button-scan-loading")).toBeNull();
    expect(screen.getByTestId("button-edit-price-0")).toBeDisabled();
    expect(screen.getByTestId("button-edit-charge-ledger-12")).toBeDisabled();
    expect(screen.queryByTestId("button-add-charge")).toBeNull();
    expect(screen.queryByTestId("button-delete-charge-12")).toBeNull();
    await openActions(page);
    expect(await screen.findByTestId("button-export-pdf")).toBeInTheDocument();
    expect(screen.queryByTestId("button-unfinalize")).toBeNull();
    expect(screen.queryByTestId("button-apply-prices")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("sends a draft back to the create screen and deletes it on request", async () => {
    const page = openDetail({
      order: invoice({ status: "DRAFT", invoiceNumber: undefined, charges: [] }),
      api: (api) => api.delete("/api/factory/customer-orders/77", { ok: true }),
    });
    expect(await screen.findByTestId("text-invoice-number")).toHaveTextContent("Order #77");
    expect(screen.getByTestId("badge-status-draft")).toHaveTextContent("Draft");
    await chooseAction(page, "button-delete-invoice");
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("This will permanently delete order #77 for Atlas Traders.");
    await page.user.click(within(dialog).getByTestId("button-confirm-delete"));
    expect(await screen.findByText("Invoice deleted successfully.")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/factory/customer-orders/77", body: undefined }]);
    expect(page.path()).toBe("/factory/invoicing?tab=invoices");
  });

  it("continues editing a draft on the create screen", async () => {
    const page = openDetail({ order: invoice({ status: "DRAFT", charges: [] }) });
    await page.user.click(await screen.findByTestId("button-continue-editing"));
    expect(page.path()).toBe("/factory/sales/new?orderId=77");
  });

  it("leads loading and verified orders to their verification screen", async () => {
    const page = openDetail({ order: invoice({ status: "VERIFIED", charges: [] }) });
    expect(await screen.findByTestId("button-go-to-verify")).toHaveTextContent("Charges & Finalize");
    expect(screen.getByTestId("badge-status-verified")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-go-to-verify"));
    expect(page.path()).toBe("/factory/sales/pending-invoices/77/verify");
  });

  it("names a loading order's step and offers the proforma comparison", async () => {
    const page = openDetail({ order: invoice({ status: "LOADING", charges: [] }) });
    expect(await screen.findByTestId("button-go-to-verify")).toHaveTextContent("View Loading");
    expect(screen.getByTestId("badge-status-loading")).toBeInTheDocument();
    await chooseAction(page, "button-proforma-vs-loaded");
    expect(page.path()).toBe("/factory/sales/pending-invoices/77/verify");
  });

  it("shows the dispatch batch to developers", async () => {
    const page = openDetail({
      role: "Developer",
      order: invoice({ dispatchBatchId: 9 }),
      api: (api) =>
        api.get("/api/factory/dispatch-batches/9", {
          batch: { id: 9, batchNumber: "DB-0009", batchDate: "2026-08-20", status: "OPEN", currency: "USD" },
          customerName: "Atlas Traders",
          proforma: { id: 12, name: "PF-12" },
          rides: [{ id: 1, rideNumber: 1, status: "DONE", baleCount: 5, totalWeightKg: "235.5" }],
          totals: { totalBales: 5, totalWeightKg: "235.5", grandTotal: "300.5" },
        }),
    });
    expect(await screen.findByText("DB-0009")).toBeInTheDocument();
    expect(screen.getByText("PF-12")).toBeInTheDocument();
    expect(screen.getByText("1 truck")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-view-dispatch-batch"));
    expect(page.path()).toBe("/factory/dispatch-batches/9");
  });

  it("shows the loading skeleton until the invoice arrives", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    openDetail({ api: (api) => api.get(ORDER_URL, async () => (await gate, invoice())) });
    expect(screen.queryByTestId("text-invoice-number")).toBeNull();
    release();
    await waitFor(() => expect(screen.getByTestId("text-invoice-number")).toHaveTextContent("INV-77"));
  });
});
