/**
 * Dispatch batch detail (/factory/dispatch-batches/:id, Developer mode): batch
 * totals across truck rides, proforma progress, adding a ride (then opening
 * its scanner), reopening a dispatched ride, cancelling the batch, and the
 * invoice preview with final invoice generation.
 */
import { screen, waitFor, within } from "@testing-library/react";
import FactoryDispatchBatchDetail from "@/pages/factory/FactoryDispatchBatchDetail";
import type { AuditScan, BatchDetail, InvoicePreview } from "@/pages/factory/factorydispatchbatchdetail/types";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const BATCH = "/api/factory/dispatch-batches/3";
type Ride = BatchDetail["rides"][number];

function ride(overrides: Partial<Ride>): Ride {
  return {
    id: 5,
    rideNumber: 1,
    truckPlate: "ABZ 1234",
    driverName: "Mwila",
    destination: null,
    notes: null,
    status: "LOADING",
    loadedAt: null,
    dispatchedAt: null,
    reopenedAt: null,
    reopenReason: null,
    createdBy: "loader",
    createdAt: "2026-12-01T08:00:00Z",
    baleCount: "2",
    totalWeightKg: "100.25",
    totalAmount: "95.5",
    ...overrides,
  };
}

function detail(status = "LOADING", overrides: Partial<BatchDetail> = {}): BatchDetail {
  return {
    batch: {
      id: 3,
      batchNumber: "DB-0003",
      batchDate: "2026-12-01",
      status,
      currency: "USD",
      priceMode: "PER_KG",
      destination: "Ndola",
      notes: "Rush order",
      customerId: 8,
      proformaId: 9,
      finalOrderId: null,
    },
    customerName: "Lusaka Traders",
    proforma: { id: 9, name: "PF-9 Lusaka", status: "ACTIVE" },
    proformaLines: [
      { id: 1, articleCode: "SHIRT-A", productName: "Mixed shirts", quantity: 2, pricePerBale: "40" },
      { id: 2, articleCode: "KIDS", productName: "Kids wear", quantity: 3, pricePerBale: "30" },
    ],
    rides: [
      ride({}),
      ride({
        id: 6,
        rideNumber: 2,
        truckPlate: null,
        driverName: null,
        status: "DISPATCHED",
        baleCount: 1,
        totalWeightKg: "49.5",
        totalAmount: "40",
      }),
    ],
    articleTotals: [
      {
        articleCode: "SHIRT-A",
        productName: "Mixed shirts",
        scannedQty: "3",
        scannedWeightKg: "149.75",
        scannedAmount: "135.5",
      },
    ],
    finalInvoice: null,
    ...overrides,
  };
}

const preview: InvoicePreview = {
  batch: null,
  customer: null,
  proforma: null,
  proformaProgress: [
    {
      articleCode: "SHIRT-A",
      productName: "Mixed shirts",
      proformaQty: 2,
      proformaPrice: "40",
      scannedQty: 3,
      remaining: -1,
      totalAmount: "135.5",
    },
  ],
  rides: [],
  articleLines: [
    { articleCode: "SHIRT-A", productName: "Mixed shirts", qty: 3, totalWeightKg: "149.75", totalAmount: "135.5" },
  ],
  totals: { totalBales: 3, totalWeightKg: "149.75", grandTotal: "135.5" },
  loadingRides: 0,
  dispatchedRides: 2,
  canGenerate: true,
  blockers: [],
};

const scans: AuditScan[] = [
  {
    id: 1,
    truckRideId: 5,
    rideNumber: 1,
    baleId: 101,
    baleReference: "BL-0001",
    articleCode: "SHIRT-A",
    productName: "Mixed shirts",
    weightKg: "50.125",
    priceUsed: "40",
    amount: "40",
    scannedBy: "loader",
    scannedAt: "2026-12-01T08:00:00Z",
    removedAt: null,
    removalReason: null,
  },
];

function openBatch(options: RenderPageOptions & { batch?: BatchDetail } = {}) {
  const { api, batch, user, ...rest } = options;
  return renderPage(<FactoryDispatchBatchDetail />, {
    appMode: "factory",
    route: "/factory/dispatch-batches/3",
    user: { role: "Developer", ...user },
    ...rest,
    api: (fake) => {
      fake.get(BATCH, batch ?? detail());
      fake.get(`${BATCH}/audit`, scans);
      fake.get(`${BATCH}/invoice-preview`, preview);
      api?.(fake);
    },
  });
}

describe("Dispatch batch detail", () => {
  it("totals the rides and shows proforma progress", async () => {
    const page = openBatch();
    expect(await screen.findByTestId("text-total-rides")).toHaveTextContent("2");
    expect(screen.getByText("1 dispatched")).toBeInTheDocument();
    expect(screen.getByTestId("text-total-bales")).toHaveTextContent("3");
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("149.75");
    expect(screen.getByTestId("text-total-value")).toHaveTextContent("USD 135.5");
    expect(screen.getByText("Per Kg")).toBeInTheDocument();
    expect(screen.getByText("Rush order")).toBeInTheDocument();
    expect(screen.getByTestId("row-progress-SHIRT-A")).toHaveTextContent("SHIRT-A23-1");
    expect(screen.getByTestId("row-progress-KIDS")).toHaveTextContent("KIDS303");
    expect(screen.getByTestId("row-ride-5")).toHaveTextContent("1ABZ 1234Mwila2100.2595.5Loading");

    await page.user.click(screen.getByTestId("button-toggle-bales"));
    expect(screen.getByTestId("button-toggle-bales")).toHaveTextContent("(3 bales · 149.75 kg)");
    expect(await screen.findByTestId("row-scan-1")).toHaveTextContent("#1BL-0001SHIRT-AMixed shirts50.12540");
  });

  it("opens the scanner for a loading ride and the read-only view for a dispatched one", async () => {
    const page = openBatch();
    await page.user.click(await screen.findByTestId("button-open-scanner-5"));
    expect(page.path()).toBe("/factory/dispatch-batches/3/rides/5/scan");
  });

  it("views a dispatched ride's scans", async () => {
    const page = openBatch();
    await page.user.click(await screen.findByTestId("button-view-scan-6"));
    expect(page.path()).toBe("/factory/dispatch-batches/3/rides/6/scan");
  });

  it("adds a truck ride with the exact request and opens its scanner", async () => {
    const page = openBatch({ api: (api) => api.post(`${BATCH}/truck-rides`, { id: 12, rideNumber: 3 }) });
    await page.user.click(await screen.findByTestId("button-add-truck-ride"));
    const dialog = await screen.findByRole("dialog", { name: "Add Truck Ride" });
    await page.user.type(within(dialog).getByTestId("input-truck-plate"), "BAZ 99");
    await page.user.type(within(dialog).getByTestId("input-ride-destination"), "Kitwe");
    await page.user.click(within(dialog).getByTestId("button-add-ride-submit"));
    await waitFor(() =>
      expect(page.sent("POST", `${BATCH}/truck-rides`)).toEqual([{ truckPlate: "BAZ 99", destination: "Kitwe" }])
    );
    await waitFor(() => expect(page.path()).toBe("/factory/dispatch-batches/3/rides/12/scan"));
  });

  it("explains a refused ride", async () => {
    const page = openBatch({
      api: (api) => api.post(`${BATCH}/truck-rides`, respond(409, { message: "Batch is locked" })),
    });
    await page.user.click(await screen.findByTestId("button-add-truck-ride"));
    await page.user.click(await screen.findByTestId("button-add-ride-submit"));
    expect(await screen.findByText("Batch is locked")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/dispatch-batches/3");
  });

  it("reopens a dispatched ride only with a reason", async () => {
    const page = openBatch({ api: (api) => api.post("/api/factory/dispatch-truck-rides/6/reopen", { ok: true }) });
    await page.user.click(await screen.findByTestId("button-reopen-ride-6"));
    const dialog = await screen.findByRole("dialog", { name: "Reopen Truck Ride" });
    const confirm = within(dialog).getByTestId("button-confirm-reopen-ride");
    expect(confirm).toBeDisabled();
    await page.user.type(within(dialog).getByTestId("textarea-reopen-reason"), "   ");
    expect(confirm).toBeDisabled();
    expect(page.writes()).toEqual([]);
    await page.user.type(within(dialog).getByTestId("textarea-reopen-reason"), "Wrong bale loaded");
    await page.user.click(confirm);
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/dispatch-truck-rides/6/reopen")).toEqual([
        { reason: "   Wrong bale loaded" },
      ])
    );
    expect(await screen.findByText("The truck ride is now back to LOADING status.")).toBeInTheDocument();
  });

  it("cancels the batch after confirmation", async () => {
    const page = openBatch({ api: (api) => api.delete(BATCH, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-cancel-batch"));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancel Dispatch Batch?" });
    await page.user.click(within(dialog).getByTestId("button-confirm-cancel-batch"));
    await waitFor(() => expect(page.writes()).toEqual([{ method: "DELETE", path: BATCH, body: {} }]));
    expect(await screen.findByText("All bales have been returned to stock.")).toBeInTheDocument();
  });

  it("previews the invoice and generates it for the chosen date", async () => {
    const page = openBatch({
      api: (api) =>
        api.post(`${BATCH}/generate-invoice`, { invoiceNumber: "INV-0042", totalBales: 3, grandTotal: "135.5" }),
    });
    await page.user.click(await screen.findByTestId("button-preview-invoice"));
    const dialog = await screen.findByRole("dialog", { name: "Invoice Preview — DB-0003" });
    expect(await within(dialog).findByText("3 bales · 149.75 kg")).toBeInTheDocument();
    expect(within(dialog).getByText("USD 135.5")).toBeInTheDocument();
    const date = within(dialog).getByTestId("input-invoice-date");
    await page.user.clear(date);
    await page.user.type(date, "2026-12-03");
    await page.user.click(within(dialog).getByTestId("button-generate-invoice-from-preview"));
    const confirm = await screen.findByRole("alertdialog", { name: "Generate Final Invoice?" });
    expect(confirm).toHaveTextContent("This will create an invoice for 3 bales totalling USD 135.5");
    await page.user.click(within(confirm).getByTestId("button-confirm-generate-invoice"));
    await waitFor(() =>
      expect(page.sent("POST", `${BATCH}/generate-invoice`)).toEqual([{ invoiceDate: "2026-12-03" }])
    );
    expect(await screen.findByText("Invoice INV-0042 — 3 bales — USD 135.5")).toBeInTheDocument();
  });

  it("lists what blocks invoicing", async () => {
    const page = openBatch({
      api: (api) =>
        api.get(`${BATCH}/invoice-preview`, { ...preview, canGenerate: false, blockers: ["Ride #1 is still loading"] }),
    });
    await page.user.click(await screen.findByTestId("button-preview-invoice"));
    expect(await screen.findByText("Ride #1 is still loading")).toBeInTheDocument();
    expect(screen.getByText("Cannot generate invoice yet")).toBeInTheDocument();
    expect(screen.queryByTestId("button-generate-invoice-from-preview")).toBeNull();
  });

  it("is read-only once invoiced and links to the invoice", async () => {
    const page = openBatch({
      batch: detail("INVOICED", { finalInvoice: { id: 77, invoiceNumber: "INV-0042", grandTotal: "135.5" } }),
    });
    await screen.findByTestId("row-ride-5");
    expect(screen.queryByTestId("button-add-truck-ride")).toBeNull();
    expect(screen.queryByTestId("button-cancel-batch")).toBeNull();
    expect(screen.queryByTestId("button-open-scanner-5")).toBeNull();
    expect(screen.queryByTestId("button-reopen-ride-6")).toBeNull();
    await page.user.click(screen.getByTestId("button-view-invoice"));
    expect(page.path()).toBe("/factory/sales/invoices/77");
  });

  it("hides changes from a view-only role", async () => {
    const page = openBatch({ role: "View Only" });
    await screen.findByTestId("row-ride-5");
    expect(screen.getByTestId("button-preview-invoice")).toBeInTheDocument();
    expect(screen.queryByTestId("button-add-truck-ride")).toBeNull();
    expect(screen.queryByTestId("button-cancel-batch")).toBeNull();
    expect(screen.queryByTestId("button-reopen-ride-6")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("offers the first ride on an empty batch", async () => {
    openBatch({ batch: detail("DRAFT", { rides: [], proformaLines: [] }) });
    expect(await screen.findByText("No truck rides yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add first ride" })).toBeInTheDocument();
  });

  it("is only available in Developer mode", async () => {
    const page = openBatch({ user: { role: "Admin" } });
    expect(await screen.findByText("Dispatch Batches is only available in Developer mode.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", BATCH)).toHaveLength(1);
  });

  it("shows a load failure with a way back", async () => {
    const page = openBatch({ api: (api) => api.get(BATCH, respond(404, { message: "Batch not found" })) });
    expect(await screen.findByText("Batch not found")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Back to list/ }));
    expect(page.path()).toBe("/factory/dispatch-batches");
  });
});
