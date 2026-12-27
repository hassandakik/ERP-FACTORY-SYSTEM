/**
 * Dispatch report (/factory/sales/loading/dispatch/:orderId[/:dispatchId]/report):
 * the printable reconciliation for all trucks or one trip's manifest, its
 * frozen-closure variant, and the Excel export (only the browser download is
 * replaced).
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import FactoryLoadingDispatchReport from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchReport";
import type { Report } from "@/pages/factory/loading-dispatch/useFactoryLoadingDispatchReportStateTypes";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { LIST_URL } from "./loadingDispatchFixtures";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: download }));

const OVERALL = `${LIST_URL}/reports/overall`;
const MANIFEST = `${LIST_URL}/7/reports/manifest`;

const bale = {
  baleReference: "BL-0002",
  articleCode: "SHIRT-A",
  productName: "Mixed shirts",
  baleId: 102,
  weightKg: 49.5,
};

function buildReport(overrides: Partial<Report> = {}): Report {
  return {
    source: "LIVE",
    generatedAt: "2026-11-03T10:00:00.000Z",
    loading: {
      orderId: 42,
      companyName: "Test Co Factory",
      customerName: "Lusaka Traders",
      proformaName: "PF-9",
      containerNumber: "MSCU1234567",
      status: "LOADING",
    },
    trip: null,
    closure: null,
    comparison: {
      articles: [
        {
          articleCode: "SHIRT-A",
          productName: "Mixed shirts",
          expectedQty: 3,
          scannedQty: 2,
          matchedQty: 2,
          missingQty: 1,
          extraQty: 0,
          expectedWeightKg: 160.25,
          scannedWeightKg: 100,
          status: "SHORT",
        },
      ],
      missingBales: [{ ...bale, reason: "NOT_SCANNED" }],
      unexpectedBales: [],
      crossTripBales: [{ ...bale, baleReference: "BL-0003", dispatchNumber: 2, expectedDispatchNumber: 1 }],
      duplicateBales: [],
      trips: [
        { id: "7", dispatchNumber: 1, truckPlate: "ABZ", status: "OPEN", scannedBales: 1, scannedWeightKg: 50.5 },
        { id: "8", dispatchNumber: 2, truckPlate: null, status: "CLOSED", scannedBales: 1, scannedWeightKg: 49.5 },
      ],
      summary: {
        loadedBales: 3,
        loadedWeightKg: 160.25,
        expectedBales: 3,
        verifiedBales: 2,
        expectedWeightKg: 160.25,
        verifiedWeightKg: 100.125,
        matchedBales: 2,
        missingBales: 1,
        unexpectedBales: 0,
        crossTripMisplacedBales: 1,
        duplicateBales: 0,
        progressPercent: 67,
        weightDifferenceKg: -60.25,
      },
    },
    scans: [{ ...bale, baleReference: "BL-0001", weightKg: 50.5, dispatchNumber: 1, scannedBy: "loader" }],
    manifestAvailable: true,
    notices: ["Trip 2 was reopened once"],
    audit: [
      {
        id: "1",
        dispatchId: "7",
        eventType: "SCAN_VERIFIED",
        actorUsername: "loader",
        createdAt: "2026-11-02T09:00:00Z",
      },
    ],
    auditTruncated: false,
    ...overrides,
  };
}

function openReport(route: string, options: RenderPageOptions = {}) {
  return renderPage(<FactoryLoadingDispatchReport />, {
    appMode: "factory",
    route,
    path: route.includes("/42/7/")
      ? "/factory/sales/loading/dispatch/:orderId/:dispatchId/report"
      : "/factory/sales/loading/dispatch/:orderId/report",
    ...options,
  });
}

function stat(label: string): string {
  return screen.getByText(label, { selector: "p" }).nextSibling?.textContent ?? "";
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("Dispatch report", () => {
  it("reconciles all trucks against the loading", async () => {
    openReport("/factory/sales/loading/dispatch/42/report", { api: (api) => api.get(OVERALL, buildReport()) });
    expect(await screen.findByRole("heading", { name: "Factory Dispatch Reconciliation" })).toBeInTheDocument();
    expect(screen.getByText("All Truck Trips · Container MSCU1234567")).toBeInTheDocument();
    expect(stat("Expected")).toBe("3");
    expect(stat("Verified")).toBe("2");
    expect(stat("Missing")).toBe("1");
    expect(stat("Wrong Truck")).toBe("1");
    expect(stat("Verified KG")).toBe("100.125");
    expect(screen.getByText("Trip 2 was reopened once")).toBeInTheDocument();
    const trips = defined(
      screen.getByRole("heading", { name: "Truck trip overview" }).parentElement,
      "...Truck trip overview' }).parentElement"
    );
    expect(within(trips).getAllByRole("row")[2]).toHaveTextContent("#002CLOSED149.5");
    expect(screen.getByRole("heading", { name: "Missing bale references (1)" })).toBeInTheDocument();
    expect(screen.getByText("NOT SCANNED")).toBeInTheDocument();
    const wrong = defined(
      screen.getByRole("heading", { name: "Wrong-truck allocations (1)" }).parentElement,
      "...uck allocations (1)' }).parentElement"
    );
    expect(within(wrong).getAllByRole("row")[1]).toHaveTextContent("BL-0003SHIRT-A—#002#00149.5");
    expect(screen.getByText("SCAN VERIFIED")).toBeInTheDocument();
    expect(screen.getByText("Live report")).toBeInTheDocument();
  });

  it("exports the server's workbook with a descriptive file name", async () => {
    const page = openReport("/factory/sales/loading/dispatch/42/report", {
      api: (api) => {
        api.get(OVERALL, buildReport());
        api.get(`${OVERALL}.xlsx`, "workbook-bytes");
      },
    });
    await screen.findByRole("heading", { name: "Factory Dispatch Reconciliation" });
    await page.user.click(screen.getByTestId("button-export-dispatch-xlsx"));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    const [blob, name] = download.mock.calls[0] as [Blob, string];
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(name).toMatch(/^factory-dispatch-mscu1234567-all-trips-live.*\.xlsx$/i);
    expect(await screen.findByText("Dispatch report exported")).toBeInTheDocument();
  });

  it("explains a failed export", async () => {
    download.mockClear();
    const page = openReport("/factory/sales/loading/dispatch/42/report", {
      api: (api) => {
        api.get(OVERALL, buildReport());
        api.get(`${OVERALL}.xlsx`, respond(500, { message: "Workbook generator down" }));
      },
    });
    await screen.findByRole("heading", { name: "Factory Dispatch Reconciliation" });
    await page.user.click(screen.getByTestId("button-export-dispatch-xlsx"));
    expect(await screen.findByText("Workbook generator down")).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
  });

  it("prints a frozen closure manifest for one trip", async () => {
    window.history.replaceState(null, "", "/?closureId=91");
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    const page = openReport("/factory/sales/loading/dispatch/42/7/report", {
      api: (api) =>
        api.get(
          MANIFEST,
          buildReport({
            source: "CLOSURE",
            trip: {
              id: "7",
              dispatchNumber: 1,
              status: "CLOSED",
              truckPlate: "ABZ",
              driverName: null,
              destination: null,
              notes: "Sealed at gate",
              containerNumberSnapshot: "MSCU7654321",
              createdByUsername: "loader",
              createdAt: "2026-11-02T08:30:00Z",
              closedAt: "2026-11-02T12:00:00Z",
              closedByUsername: "supervisor",
            },
            closure: {
              id: "91",
              revision: 1,
              closedByUsername: "supervisor",
              closedAt: "2026-11-02T12:00:00Z",
              discrepancyReason: "Short one bale",
              approvedWithDiscrepancies: true,
              reopenedAt: null,
              reopenReason: null,
            },
            notices: [],
            audit: [],
          })
        ),
    });
    expect(await screen.findByRole("heading", { name: "Factory Dispatch Manifest" })).toBeInTheDocument();
    expect(page.api.callsTo("GET", MANIFEST)[0].url).toContain("closureId=91");
    expect(screen.getByText("Dispatch #001 · Container MSCU7654321")).toBeInTheDocument();
    expect(screen.getByText("FROZEN CLOSURE RECORD")).toBeInTheDocument();
    expect(screen.getByText("Short one bale")).toBeInTheDocument();
    expect(screen.getByText("No audit events recorded.")).toBeInTheDocument();
    expect(screen.getByText("Historical / Frozen")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-print-dispatch-report"));
    expect(print).toHaveBeenCalledTimes(1);
    await page.user.click(screen.getByRole("button", { name: /Back to trip/ }));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42/7");
  });

  it("refuses a closure reference without a trip", () => {
    window.history.replaceState(null, "", "/?closureId=91");
    const page = openReport("/factory/sales/loading/dispatch/42/report");
    expect(screen.getByText("Invalid loading, truck or historical closure reference.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", OVERALL)).toEqual([]);
  });

  it("shows a load failure and retries", async () => {
    const page = openReport("/factory/sales/loading/dispatch/42/report", {
      api: (api) => api.get(OVERALL, respond(500, { message: "Report unavailable" })),
    });
    expect(await screen.findByText("Report unavailable")).toBeInTheDocument();
    page.api.get(OVERALL, buildReport());
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Factory Dispatch Reconciliation" })).toBeInTheDocument();
  });
});
