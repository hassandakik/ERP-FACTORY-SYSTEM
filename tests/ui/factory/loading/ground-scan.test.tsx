/**
 * Ground Scan (Bale Stock Entry → Ground Scan): an operator types each bale
 * reference found on the floor and presses Enter; the bale is looked up and
 * saved to the shared list, with duplicate, unknown and refused scans
 * explained. The verification workbook compares the live stock list with the
 * scans (only the file writer is replaced).
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import type ExcelJS from "exceljs";
import GroundScan from "@/pages/factory/bale-stock-entry/GroundScan";
import type { GroundScanItem } from "@/pages/factory/groundscan/types";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const files = vi.hoisted(() => ({ written: [] as Array<{ workbook: unknown; name: string }> }));
vi.mock("@/lib/excelHelper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/excelHelper")>()),
  writeFile: async (workbook: unknown, name: string) => {
    files.written.push({ workbook, name });
  },
}));

const ITEMS = "/api/factory/ground-scan-items";

function item(overrides: Partial<GroundScanItem>): GroundScanItem {
  return {
    id: 1,
    location_id: null,
    reference_number: "BL-0001",
    article_code: "SHIRT-A",
    product_name: "Mixed shirts",
    weight_kg: "50.5",
    status: "IN_STOCK",
    is_in_loading_order: false,
    scanned_at: "2026-11-30T08:00:00Z",
    date_bale_produced: "2026-11-01",
    worker_name: "Mwila",
    ...overrides,
  };
}

const scans = [
  item({}),
  item({
    id: 2,
    reference_number: "BL-0099",
    article_code: "JEANS",
    product_name: "Denim",
    weight_kg: "45",
    status: "LOADED",
    date_bale_produced: null,
    worker_name: null,
  }),
  item({ id: 3, reference_number: "BL-OTHER", location_id: 4 }),
];

const localScans = [
  {
    refCode: "BL-LOCAL",
    articleCode: "X",
    productName: "Old",
    weightKg: 10,
    status: "IN_STOCK",
    scannedAt: "2026-01-01T00:00:00.000Z",
  },
];

/** Scans an earlier version kept in this browser, present before Ground Scan mounts. */
function WithLocalScans() {
  window.localStorage.setItem("ground_scan_bales", JSON.stringify(localScans));
  return <GroundScan />;
}

function openGroundScan(options: RenderPageOptions & { ui?: React.ReactElement } = {}) {
  const { api, ui, ...rest } = options;
  return renderPage(ui ?? <GroundScan />, {
    appMode: "factory",
    route: "/factory/bale-stock-entry",
    ...rest,
    api: (fake) => {
      fake.get("/api/factory/stock-entry/in-stock-locations", [{ id: 4, name: "Warehouse B", count: 9 }]);
      fake.get(ITEMS, scans);
      api?.(fake);
    },
  });
}

async function scan(page: ReturnType<typeof openGroundScan>, code: string) {
  await page.user.type(await screen.findByTestId("input-ground-scan"), code + "{Enter}");
}

afterEach(() => {
  files.written = [];
});

describe("Ground Scan", () => {
  it("lists this location's scans with the count and total weight", async () => {
    openGroundScan();
    expect(await screen.findByTestId("row-ground-scan-BL-0001")).toBeInTheDocument();
    expect(screen.queryByTestId("row-ground-scan-BL-OTHER")).toBeNull();
    expect(screen.getByTestId("text-ground-scan-count")).toHaveTextContent("2 bales scanned");
    expect(screen.getByTestId("text-ground-scan-weight")).toHaveTextContent("95.5 kg total weight");
    expect(screen.getByTestId("text-ground-scan-date-produced-BL-0001")).toHaveTextContent("01/11/2026");
    expect(screen.getByTestId("text-ground-scan-worker-BL-0001")).toHaveTextContent("Mwila");
    expect(screen.getByTestId("text-ground-scan-status-BL-0099")).toHaveTextContent("Loading");
    expect(screen.getByTestId("text-ground-scan-worker-BL-0099")).toHaveTextContent("—");
  });

  it("looks up and saves a typed bale with the exact request", async () => {
    const page = openGroundScan({
      api: (api) => {
        api.get("/api/lookup/reference/:ref", {
          baleInfo: { productName: "Kids wear", weightKg: "38.25", status: "IN_STOCK", isInLoadingOrder: false },
          product: { articleCode: "KIDS-1", name: "Kids" },
        });
        api.post(ITEMS, respond(201, { id: 9 }));
      },
    });
    await scan(page, "bl-0005");
    await waitFor(() => expect(page.sent("POST", ITEMS)).toHaveLength(1));
    expect(page.sent("POST", ITEMS)[0]).toEqual({
      locationId: "all",
      referenceNumber: "BL-0005",
      articleCode: "KIDS-1",
      productName: "Kids wear",
      weightKg: 38.25,
      status: "IN_STOCK",
      isInLoadingOrder: false,
    });
    expect(await screen.findByText("Kids wear — IN_STOCK")).toBeInTheDocument();
    expect(screen.getByTestId("input-ground-scan")).toHaveValue("");
  });

  it("refuses a bale already on the list without asking the server", async () => {
    const page = openGroundScan();
    await screen.findByTestId("row-ground-scan-BL-0001");
    await scan(page, "BL-0001");
    expect(await screen.findByTestId("text-ground-scan-error")).toHaveTextContent(
      "This bale has already been scanned: BL-0001"
    );
    expect(page.api.callsTo("GET", /\/api\/lookup\/reference/)).toEqual([]);
    expect(page.writes()).toEqual([]);
  });

  it.each([
    [respond(404, { message: "nope" }), null, "Not found: BL-7777"],
    [respond(500, { message: "down" }), null, "Lookup failed — try again"],
    [{ baleInfo: { status: "SOLD" } }, respond(409, { message: "dup" }), "This bale has already been scanned: BL-7777"],
    [{ baleInfo: { status: "SOLD" } }, respond(403, { message: "Scanning is locked" }), "Scanning is locked"],
    [
      { baleInfo: { status: "SOLD" } },
      respond(503, { message: "busy" }),
      "Server error (HTTP 503) — retry or contact support",
    ],
  ])("explains a refused scan (%#)", async (lookup, save, message) => {
    const page = openGroundScan({
      api: (api) => {
        api.get("/api/lookup/reference/:ref", lookup);
        if (save) api.post(ITEMS, save);
      },
    });
    await scan(page, "BL-7777");
    expect(await screen.findByTestId("text-ground-scan-error")).toHaveTextContent(message);
  });

  it("removes one scan and clears the list after confirmation", async () => {
    const page = openGroundScan({
      api: (api) => {
        api.delete(`${ITEMS}/:id`, respond(204));
        api.delete(ITEMS, respond(204));
      },
    });
    await page.user.click(await screen.findByRole("button", { name: "Remove scan BL-0099" }));
    await waitFor(() => expect(page.api.callsTo("DELETE", `${ITEMS}/2`)).toHaveLength(1));
    await page.user.click(screen.getByTestId("button-ground-scan-clear"));
    const dialog = await screen.findByRole("alertdialog", { name: "Clear all scans?" });
    expect(dialog).toHaveTextContent("remove all 2 scanned bales");
    await page.user.click(within(dialog).getByRole("button", { name: "Clear All" }));
    await waitFor(() => expect(page.api.callsTo("DELETE", ITEMS)).toHaveLength(1));
    expect(page.api.callsTo("DELETE", ITEMS)[0].query.get("locationId")).toBe("all");
  });

  it("exports the stock-versus-ground reconciliation workbook", async () => {
    const page = openGroundScan({
      api: (api) =>
        api.get("/api/factory/stock-entry/in-stock", [
          { referenceNumber: "BL-0001", articleCode: "SHIRT-A", productName: "Mixed shirts", weightKg: "50.5" },
          {
            referenceNumber: "BL-0002",
            articleCode: "shirt-a",
            productName: "Mixed shirts",
            weightKg: "49.5",
            stockEntryDate: "2026-10-02",
            workerName: "Bwalya",
          },
        ]),
    });
    await screen.findByTestId("row-ground-scan-BL-0001");
    await page.user.click(screen.getByTestId("button-ground-scan-export"));
    await waitFor(() => expect(files.written).toHaveLength(1));
    const { workbook, name } = files.written[0] as { workbook: ExcelJS.Workbook; name: string };
    expect(name).toMatch(/^ground-verification-.*\.xlsx$/);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Summary", "Missing Bales", "Extra Bales"]);

    const summary = defined(workbook.getWorksheet("Summary"), "workbook.getWorksheet('Summary')");
    expect(summary.getRow(1).getCell(1).value).toBe("Ground Stock Verification Report — All Locations");
    expect([1, 3, 5, 7].map((col) => summary.getRow(5).getCell(col).value)).toEqual([2, 2, 1, 1]);
    const articles = [8, 9].map((row) => (summary.getRow(row).values as unknown[]).slice(1, 9));
    expect(articles).toEqual([
      ["JEANS", "Denim", 0, 0, 1, 45, 0, 0],
      ["SHIRT-A", "Mixed shirts", 2, 100, 1, 50.5, 1, 49.5],
    ]);

    const missing = defined(workbook.getWorksheet("Missing Bales"), "workbook.getWorksheet('Missing Bales')");
    expect((missing.getRow(5).values as unknown[]).slice(1)).toEqual([
      "BL-0002",
      "shirt-a",
      "Mixed shirts",
      49.5,
      "2026-10-02",
      "Bwalya",
    ]);
    const extra = defined(workbook.getWorksheet("Extra Bales"), "workbook.getWorksheet('Extra Bales')");
    expect((extra.getRow(5).values as unknown[]).slice(1)).toEqual([
      "BL-0099",
      "JEANS",
      "Denim",
      45,
      "LOADED",
      "—",
      "—",
    ]);
  });

  it("explains a failed export and keeps the list", async () => {
    const page = openGroundScan({
      api: (api) => api.get("/api/factory/stock-entry/in-stock", respond(500, { message: "down" })),
    });
    await screen.findByTestId("row-ground-scan-BL-0001");
    await page.user.click(screen.getByTestId("button-ground-scan-export"));
    expect(await screen.findByText("Failed to fetch available system stock")).toBeInTheDocument();
    expect(files.written).toEqual([]);
  });

  it("uploads scans left in this browser by an earlier version", async () => {
    const page = openGroundScan({
      ui: <WithLocalScans />,
      api: (api) => api.post(`${ITEMS}/bulk`, { inserted: 1, skipped: 2 }),
    });
    expect(await screen.findByText("You have 1 locally stored scan from a previous session")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-ground-scan-upload-local"));
    await waitFor(() => expect(page.sent("POST", `${ITEMS}/bulk`)).toHaveLength(1));
    expect(page.sent("POST", `${ITEMS}/bulk`)[0]).toEqual({ locationId: "all", items: localScans });
    expect(await screen.findByText("1 bales uploaded, 2 skipped (duplicates).")).toBeInTheDocument();
    expect(window.localStorage.getItem("ground_scan_bales")).toBeNull();
  });

  it("discards scans left in this browser without sending them", async () => {
    const page = openGroundScan({ ui: <WithLocalScans /> });
    await page.user.click(await screen.findByTestId("button-ground-scan-discard-local"));
    expect(await screen.findByText("Your locally stored scans have been cleared.")).toBeInTheDocument();
    expect(screen.queryByTestId("button-ground-scan-upload-local")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("says when nothing is scanned yet", async () => {
    openGroundScan({ api: (api) => api.get(ITEMS, []) });
    expect(await screen.findByText("Scan a bale to add it to the list")).toBeInTheDocument();
    expect(screen.getByTestId("button-ground-scan-export")).toBeDisabled();
  });
});
