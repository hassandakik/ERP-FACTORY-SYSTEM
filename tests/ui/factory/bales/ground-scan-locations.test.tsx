/**
 * Ground Scan for one location: which list and stock it verifies against, what
 * the verification workbook says when everything (or nothing) matches, and what
 * a failed load, removal or clear looks like. The workbook is read back from
 * the file the browser would save.
 */
import { screen, waitFor, within } from "@testing-library/react";
import GroundScan from "@/pages/factory/bale-stock-entry/GroundScan";
import type { GroundScanItem } from "@/pages/factory/groundscan/types";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, readWorkbook } from "../downloads";

const ITEMS = "/api/factory/ground-scan-items";
const STOCK = "/api/factory/stock-entry/in-stock";
const LOCATIONS = "/api/factory/stock-entry/in-stock-locations";

const item = (id: number, overrides: Partial<GroundScanItem> = {}): GroundScanItem => ({
  id,
  location_id: 4,
  reference_number: `BL-${id}`,
  article_code: "SHIRT-A",
  product_name: "Mixed shirts",
  weight_kg: "50",
  status: "IN_STOCK",
  is_in_loading_order: false,
  scanned_at: "2026-11-30T08:00:00Z",
  date_bale_produced: null,
  worker_name: null,
  ...overrides,
});
const stock = (id: number, overrides: object = {}) => ({
  referenceNumber: `BL-${id}`,
  articleCode: "SHIRT-A",
  productName: "Mixed shirts",
  weightKg: "50",
  ...overrides,
});

/** Opens Ground Scan as it was left: on the location this browser used last. */
function open(locationId: string, api?: RenderPageOptions["api"]) {
  function LastUsedLocation() {
    window.localStorage.setItem("ground_scan_locationId", locationId);
    return <GroundScan />;
  }
  return renderPage(<LastUsedLocation />, {
    appMode: "factory",
    api: (fake) => {
      fake.get(LOCATIONS, [{ id: 4, name: "Warehouse B", count: 9 }]).get(ITEMS, [item(1), item(2)]);
      api?.(fake);
    },
  });
}

async function exportSheets(page: ReturnType<typeof open>, saved: ReturnType<typeof captureDownloads>) {
  await screen.findByTestId("row-ground-scan-BL-1");
  await page.user.click(screen.getByTestId("button-ground-scan-export"));
  await waitFor(() => expect(saved).toHaveLength(1), { timeout: 4000 });
  return readWorkbook(saved[0]);
}

afterEach(() => window.localStorage.clear());

describe("Ground Scan for one location", () => {
  it("verifies the location used last against its own stock", async () => {
    const page = open("4");
    expect(await screen.findByText("Warehouse B", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/verifying against/)).toHaveTextContent("Warehouse B (9 system bales)");
    expect(await screen.findByTestId("row-ground-scan-BL-2")).toBeInTheDocument();
    expect(page.api.callsTo("GET", ITEMS)[0].query.get("locationId")).toBe("4");
    await page.user.click(screen.getByTestId("trigger-ground-scan-location"));
    await page.user.click(await screen.findByRole("option", { name: "All locations" }));
    await waitFor(() => expect(page.api.callsTo("GET", ITEMS).at(-1)?.query.get("locationId")).toBe("all"));
    expect(screen.queryByText(/verifying against/)).toBeNull();
    expect(window.localStorage.getItem("ground_scan_locationId")).toBe("all");
  });

  it("keeps a location that no longer holds stock selected instead of falling back to all locations", async () => {
    const page = open("7", (api) => api.get(ITEMS, [item(1, { location_id: 7 })]));
    expect(await screen.findByTestId("row-ground-scan-BL-1")).toBeInTheDocument();
    expect(screen.queryByText(/verifying against/)).toBeNull();
    await page.user.click(screen.getByTestId("trigger-ground-scan-location"));
    expect(await screen.findByRole("option", { name: "Location 7" })).toHaveAttribute("aria-selected", "true");
    await page.user.keyboard("{Escape}");
    await page.user.type(screen.getByTestId("input-ground-scan"), "BL-1{Enter}");
    expect(await screen.findByTestId("text-ground-scan-error")).toHaveTextContent("already been scanned");
  });

  it("says no bale is missing when every stock bale was found", async () => {
    const saved = captureDownloads();
    const page = open("4", (api) => api.get(STOCK, [stock(1), stock(2)]));
    const sheets = await exportSheets(page, saved);
    expect(page.api.callsTo("GET", STOCK)[0].query.get("locationId")).toBe("4");
    expect(Object.keys(sheets)).toEqual(["Summary", "Missing Bales"]);
    expect(sheets.Summary[0][0]).toBe("Ground Stock Verification Report — Warehouse B");
    expect([0, 2, 4, 6].map((column) => sheets.Summary[4][column])).toEqual([2, 2, 0, 0]);
    expect(sheets["Missing Bales"][4][0]).toBe("No missing bales — all system bales were found on the ground.");
    expect(sheets["Missing Bales"].at(-1)?.slice(0, 4)).toEqual([
      "Total missing: 0 bales",
      "Total missing: 0 bales",
      "Total missing: 0 bales",
      0,
    ]);
  });

  it("lists missing and extra bales whose details were never recorded", async () => {
    const saved = captureDownloads();
    const bare = { articleCode: "", productName: "", weightKg: "" };
    const page = open("9", (api) => {
      api.get(ITEMS, [
        item(1, { location_id: 9 }),
        item(2, { location_id: 9, article_code: null, product_name: null, weight_kg: null, status: null }),
      ]);
      api.get(STOCK, [stock(3, bare), stock(4)]);
    });
    const sheets = await exportSheets(page, saved);
    expect(sheets.Summary[0][0]).toBe("Ground Stock Verification Report — Location 9");
    expect(sheets["Missing Bales"].slice(4, 6)).toEqual([
      ["BL-3", "—", "—", 0, "—", "—"],
      ["BL-4", "SHIRT-A", "Mixed shirts", 50, "—", "—"],
    ]);
    expect(sheets["Extra Bales"].slice(4, 6)).toEqual([
      ["BL-1", "SHIRT-A", "Mixed shirts", 50, "IN_STOCK", "—", "—"],
      ["BL-2", "—", "Unknown", 0, "", "—", "—"],
    ]);
  });

  it("does not export when the current scans cannot be read", async () => {
    const saved = captureDownloads();
    let down = false;
    const page = open("4", (api) =>
      api.get(STOCK, [stock(1)]).get(ITEMS, () => (down ? respond(500, { message: "down" }) : [item(1)]))
    );
    await screen.findByTestId("row-ground-scan-BL-1");
    down = true;
    await page.user.click(screen.getByTestId("button-ground-scan-export"));
    expect(await screen.findByText("Failed to fetch current ground scans")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it("clears only the selected location and keeps the list when that is refused", async () => {
    const page = open("4", (api) => api.delete(ITEMS, respond(403, { message: "Supervisors only" })));
    await page.user.click(await screen.findByTestId("button-ground-scan-clear"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Clear All" }));
    await waitFor(() => expect(page.api.callsTo("DELETE", ITEMS)).toHaveLength(1));
    expect(page.api.callsTo("DELETE", ITEMS)[0].query.get("locationId")).toBe("4");
    expect(screen.getByTestId("row-ground-scan-BL-1")).toBeInTheDocument();
  });
});
