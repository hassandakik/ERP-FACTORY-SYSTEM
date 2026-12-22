/**
 * Dispatch batch truck-ride scanner
 * (/factory/dispatch-batches/:batchId/rides/:rideId/scan): a loader scans
 * bales onto one truck ride, sees the bale count, weight and value plus the
 * proforma target per article, removes a wrong bale and marks the truck
 * dispatched. Dispatched or cancelled rides are read-only.
 */
import { screen, waitFor, within } from "@testing-library/react";
import FactoryDispatchBatchScan from "@/pages/factory/dispatch-batch-scan/FactoryDispatchBatchScan";
import type { AuditScan, BatchDetail } from "@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const BATCH = "/api/factory/dispatch-batches/3";
const AUDIT = `${BATCH}/audit`;
const SCAN = "/api/factory/dispatch-truck-rides/5/scan-bale";

function batchDetail(rideStatus = "LOADING", batchStatus = "OPEN"): BatchDetail {
  return {
    batch: {
      id: 3,
      batchNumber: "DB-0003",
      batchDate: "2026-12-01",
      status: batchStatus,
      currency: "USD",
      priceMode: "PROFORMA",
      destination: null,
      proformaId: 9,
    },
    customerName: "Lusaka Traders",
    proforma: { id: 9, name: "PF-9 Lusaka" },
    proformaLines: [
      { id: 1, articleCode: "SHIRT-A", productName: "Mixed shirts", quantity: 2, pricePerBale: "40" },
      { id: 2, articleCode: "JEANS", productName: "Denim", quantity: 1, pricePerBale: "55" },
      { id: 3, articleCode: "KIDS", productName: "Kids wear", quantity: 3, pricePerBale: "30" },
    ],
    rides: [
      {
        id: 5,
        rideNumber: 2,
        truckPlate: "ABZ 1234",
        driverName: null,
        status: rideStatus,
        baleCount: 2,
        totalWeightKg: "100",
        totalAmount: "95",
      },
    ],
    articleTotals: [
      {
        articleCode: "SHIRT-A",
        productName: "Mixed shirts",
        scannedQty: "2",
        scannedWeightKg: "100",
        scannedAmount: "80",
      },
      { articleCode: "JEANS", productName: "Denim", scannedQty: 2, scannedWeightKg: "90", scannedAmount: "110" },
    ],
  };
}

function scanRow(overrides: Partial<AuditScan>): AuditScan {
  return {
    id: 1,
    truckRideId: 5,
    rideNumber: 2,
    baleId: 101,
    baleReference: "BL-0001",
    articleCode: "SHIRT-A",
    productName: "Mixed shirts",
    weightKg: "50.5",
    priceUsed: "40",
    amount: "40",
    scannedBy: "loader",
    scannedAt: "2026-12-01T08:00:00Z",
    removedAt: null,
    ...overrides,
  };
}

const audit = [
  scanRow({}),
  scanRow({ id: 2, baleId: 102, baleReference: "BL-0002", weightKg: "49.75", amount: "55.5", articleCode: null }),
  scanRow({ id: 3, baleReference: "BL-GONE", removedAt: "2026-12-01T09:00:00Z" }),
  scanRow({ id: 4, truckRideId: 6, baleReference: "BL-OTHER-RIDE" }),
];

function openScanner(options: RenderPageOptions & { detail?: BatchDetail } = {}) {
  const { api, detail, ...rest } = options;
  return renderPage(<FactoryDispatchBatchScan />, {
    appMode: "factory",
    route: "/factory/dispatch-batches/3/rides/5/scan",
    ...rest,
    api: (fake) => {
      fake.get(BATCH, detail ?? batchDetail());
      fake.get(AUDIT, audit);
      api?.(fake);
    },
  });
}

async function scan(page: ReturnType<typeof openScanner>, code: string) {
  await page.user.type(await screen.findByTestId("input-scan-barcode"), code + "{Enter}");
}

describe("Dispatch batch ride scanner", () => {
  it("totals this ride's live scans and shows proforma progress", async () => {
    openScanner();
    expect(await screen.findByTestId("row-scan-1")).toHaveTextContent("BL-0001SHIRT-AMixed shirts50.54040");
    expect(screen.getByTestId("row-scan-2")).toHaveTextContent("BL-0002—Mixed shirts49.754055.5");
    expect(screen.queryByText("BL-GONE")).toBeNull();
    expect(screen.queryByText("BL-OTHER-RIDE")).toBeNull();
    expect(screen.getByTestId("text-scan-bale-count")).toHaveTextContent("2");
    expect(screen.getByTestId("text-scan-weight")).toHaveTextContent("100.25");
    expect(screen.getByTestId("text-scan-value")).toHaveTextContent("USD 95.5");
    expect(screen.getByText("Ride #2")).toBeInTheDocument();
    expect(within(screen.getByTestId("dispatch-scan-proforma-progress")).getByText("PF-9 Lusaka")).toBeInTheDocument();
    expect(screen.getByTestId("sidebar-progress-SHIRT-A")).toHaveTextContent("Done");
    expect(screen.getByTestId("sidebar-progress-JEANS")).toHaveTextContent("+1 over");
    expect(screen.getByTestId("sidebar-progress-KIDS")).toHaveTextContent("3 remaining");
  });

  it("scans a typed reference with the exact request and confirms it", async () => {
    const page = openScanner({
      api: (api) => api.post(SCAN, { bale: { referenceNumber: "BL-0009", articleCode: "KIDS", weightKg: "38.5" } }),
    });
    await scan(page, "  BL-0009 ");
    await waitFor(() => expect(page.sent("POST", SCAN)).toEqual([{ barcode: "BL-0009" }]));
    expect(await screen.findByTestId("scan-feedback-success")).toHaveTextContent("✓ BL-0009 — KIDS — 38.5 kg");
    expect(screen.getByTestId("input-scan-barcode")).toHaveValue("");
  });

  it("warns when a scan goes over the proforma quantity", async () => {
    const page = openScanner({
      api: (api) => api.post(SCAN, { overageWarning: true, message: "JEANS is over the proforma by 1" }),
    });
    await scan(page, "BL-0010");
    expect(await screen.findByTestId("scan-feedback-warn")).toHaveTextContent("⚠ JEANS is over the proforma by 1");
  });

  it.each([
    [409, "Bale BL-0001 is already on ride #2"],
    [404, "Unknown barcode BL-404"],
  ])("explains a refused scan (HTTP %i)", async (status, message) => {
    const page = openScanner({ api: (api) => api.post(SCAN, respond(status, { message })) });
    await scan(page, "BL-X");
    expect(await screen.findByTestId("scan-feedback-error")).toHaveTextContent(message);
    expect(screen.getByTestId("input-scan-barcode")).toHaveValue("");
  });

  it("counts a scan without a weight or amount as zero and keeps the first total per article", async () => {
    const detail = batchDetail();
    detail.articleTotals.push({
      articleCode: "KIDS",
      productName: "Kids wear",
      scannedQty: 1,
      scannedWeightKg: "30",
      scannedAmount: "30",
    });
    detail.articleTotals.push({
      articleCode: "KIDS",
      productName: "Kids wear",
      scannedQty: 3,
      scannedWeightKg: "90",
      scannedAmount: "90",
    });
    openScanner({ detail, api: (api) => api.get(AUDIT, [scanRow({ weightKg: "", amount: "" })]) });
    await screen.findByTestId("row-scan-1");
    expect(screen.getByTestId("text-scan-weight")).toHaveTextContent("0");
    expect(screen.getByTestId("text-scan-value")).toHaveTextContent("USD 0");
    expect(screen.getByTestId("sidebar-progress-KIDS")).toHaveTextContent("2 remaining");
  });

  it("shows the latest scan's feedback, with an unreadable weight as 0 kg", async () => {
    const page = openScanner({
      api: (api) => api.post(SCAN, { overageWarning: true, message: "KIDS is over the proforma by 1" }),
    });
    await scan(page, "BL-0011");
    expect(await screen.findByTestId("scan-feedback-warn")).toBeInTheDocument();
    page.api.post(SCAN, { bale: { referenceNumber: "BL-0012", articleCode: "KIDS", weightKg: "n/a" } });
    await scan(page, "BL-0012");
    expect(await screen.findByTestId("scan-feedback-success")).toHaveTextContent("✓ BL-0012 — KIDS — 0 kg");
    expect(screen.queryByTestId("scan-feedback-warn")).toBeNull();
  });

  it("shows the ride without scans when its scan list cannot be loaded", async () => {
    const page = openScanner({ api: (api) => api.get(AUDIT, respond(500, { message: "Audit offline" })) });
    expect(await screen.findByText("Ride #2")).toBeInTheDocument();
    await waitFor(() => expect(page.api.callsTo("GET", AUDIT).length).toBeGreaterThan(0));
    expect(await screen.findByText("No bales scanned yet")).toBeInTheDocument();
  });

  it("ignores Enter on an empty scan box", async () => {
    const page = openScanner();
    await scan(page, "   ");
    expect(page.writes()).toEqual([]);
  });

  it("removes a bale after confirmation", async () => {
    const page = openScanner({ api: (api) => api.delete("/api/factory/dispatch-bale-scans/:id", { ok: true }) });
    await page.user.click(within(await screen.findByTestId("row-scan-2")).getByRole("button", { name: "Remove" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove Bale?" });
    await page.user.click(within(dialog).getByTestId("button-confirm-remove-scan"));
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/factory/dispatch-bale-scans/2", body: {} }])
    );
    expect(await screen.findByText("Bale returned to IN_STOCK.")).toBeInTheDocument();
  });

  it("keeps the bale when the removal is refused", async () => {
    const page = openScanner({
      api: (api) => api.delete("/api/factory/dispatch-bale-scans/:id", respond(409, { message: "Ride is locked" })),
    });
    await page.user.click(await screen.findByTestId("button-remove-scan-1"));
    await page.user.click(await screen.findByTestId("button-confirm-remove-scan"));
    expect(await screen.findByText("Ride is locked")).toBeInTheDocument();
    expect(screen.getByTestId("row-scan-1")).toBeInTheDocument();
  });

  it("marks the truck dispatched and returns to the batch", async () => {
    const page = openScanner({ api: (api) => api.post("/api/factory/dispatch-truck-rides/5/dispatch", { ok: true }) });
    await page.user.click(await screen.findByTestId("button-dispatch-ride"));
    const dialog = await screen.findByRole("alertdialog", { name: "Mark Truck as Dispatched?" });
    expect(dialog).toHaveTextContent("Ride #2 has 2 bales (100.25 kg)");
    await page.user.click(within(dialog).getByTestId("button-confirm-dispatch-ride"));
    await waitFor(() => expect(page.sent("POST", "/api/factory/dispatch-truck-rides/5/dispatch")).toEqual([{}]));
    await waitFor(() => expect(page.path()).toBe("/factory/dispatch-batches/3"));
  });

  it("stays on the ride when dispatching is refused", async () => {
    const page = openScanner({
      api: (api) =>
        api.post("/api/factory/dispatch-truck-rides/5/dispatch", respond(409, { message: "Batch is invoiced" })),
    });
    await page.user.click(await screen.findByTestId("button-dispatch-ride"));
    await page.user.click(await screen.findByTestId("button-confirm-dispatch-ride"));
    expect(await screen.findByText("Batch is invoiced")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/dispatch-batches/3/rides/5/scan");
  });

  it("cannot dispatch an empty ride", async () => {
    openScanner({ api: (api) => api.get(AUDIT, []) });
    expect(await screen.findByText("No bales scanned yet")).toBeInTheDocument();
    expect(screen.getByText("Scan a barcode above to get started")).toBeInTheDocument();
    expect(screen.getByTestId("button-dispatch-ride")).toBeDisabled();
  });

  it.each([
    ["DISPATCHED", "OPEN", "This ride is DISPATCHED. Scanning is locked."],
    ["CANCELLED", "OPEN", "This ride is CANCELLED."],
  ])("locks a %s ride", async (rideStatus, batchStatus, notice) => {
    const page = openScanner({ detail: batchDetail(rideStatus, batchStatus) });
    expect(await screen.findByText(new RegExp(notice.replace(/\./g, "\\.")))).toBeInTheDocument();
    await screen.findByTestId("row-scan-1");
    expect(screen.queryByTestId("input-scan-barcode")).toBeNull();
    expect(screen.queryByTestId("button-dispatch-ride")).toBeNull();
    expect(screen.queryByTestId("button-remove-scan-1")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("locks scanning once the batch is invoiced", async () => {
    openScanner({ detail: batchDetail("LOADING", "INVOICED") });
    await screen.findByTestId("row-scan-1");
    expect(screen.queryByTestId("input-scan-barcode")).toBeNull();
    expect(screen.queryByTestId("button-dispatch-ride")).toBeNull();
  });

  it("says when the ride is not part of the batch and goes back", async () => {
    const detail = batchDetail();
    detail.rides = [];
    const page = openScanner({ detail });
    expect(await screen.findByText("Ride or batch not found")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(page.path()).toBe("/factory/dispatch-batches/3");
  });

  it("goes back to the batch from the header", async () => {
    const page = openScanner();
    await page.user.click(await screen.findByRole("button", { name: "Back" }));
    expect(page.path()).toBe("/factory/dispatch-batches/3");
  });

  it("says the ride is not found when the batch and its scans cannot load", async () => {
    openScanner({
      api: (api) =>
        api
          .get(BATCH, respond(500, { message: "Batch offline" }))
          .get(AUDIT, respond(500, { message: "Audit offline" })),
    });
    expect(await screen.findByText("Ride or batch not found")).toBeInTheDocument();
    expect(screen.queryByTestId("input-scan-barcode")).toBeNull();
  });

  it("counts unweighed scans as zero and uses the first total reported for an article", async () => {
    const detail = batchDetail();
    detail.articleTotals = [
      { articleCode: "KIDS", productName: "Kids wear", scannedQty: 3, scannedWeightKg: "0", scannedAmount: "0" },
      { articleCode: "KIDS", productName: "Kids wear", scannedQty: 1, scannedWeightKg: "0", scannedAmount: "0" },
    ];
    openScanner({
      detail,
      api: (api) => api.get(AUDIT, [scanRow({ weightKg: "", amount: "" }), scanRow({ id: 2, baleId: 102 })]),
    });
    await screen.findByTestId("row-scan-1");
    expect(screen.getByTestId("text-scan-weight")).toHaveTextContent("50.5");
    expect(screen.getByTestId("text-scan-value")).toHaveTextContent("USD 40");
    expect(screen.getByTestId("sidebar-progress-KIDS")).toHaveTextContent("Done");
  });

  it("shows the scan in progress, then 0 kg for a bale without a recorded weight", async () => {
    let release: () => void = () => undefined;
    const page = openScanner({
      api: (api) =>
        api.post(
          SCAN,
          () =>
            new Promise((resolve) => {
              release = () => resolve({ bale: { referenceNumber: "BL-0011", articleCode: "KIDS", weightKg: "" } });
            })
        ),
    });
    await scan(page, "BL-0011");
    expect(await screen.findByText("Scanning...")).toBeInTheDocument();
    expect(screen.getByTestId("input-scan-barcode")).toBeDisabled();
    release();
    expect(await screen.findByTestId("scan-feedback-success")).toHaveTextContent("✓ BL-0011 — KIDS — 0 kg");
    // The feedback banner clears itself after about two seconds.
    await waitFor(() => expect(screen.queryByTestId("scan-feedback-success")).toBeNull(), { timeout: 4000 });
  });
});
