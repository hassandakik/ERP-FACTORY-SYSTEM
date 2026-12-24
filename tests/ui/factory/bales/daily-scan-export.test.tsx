/**
 * Daily Scan beyond the happy path: codes typed with nothing in them, a reply
 * without a reason, how each bale status reads, and the workbook of the day.
 */
import { screen, waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import DailyScan from "@/pages/factory/bale-stock-entry/DailyScan";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, readWorkbook } from "../downloads";

const SCANS = "/api/factory/daily-bale-scans";
const today = () => new Date().toLocaleDateString("en-CA");

const bale = (id: number, overrides: object = {}) => ({
  id,
  company_id: 1,
  reference_number: `REF-${id}`,
  article_code: `ART-${id}`,
  product_name: `Product ${id}`,
  weight_kg: "50.5",
  status: "IN_STOCK",
  is_in_loading_order: false,
  is_deleted: false,
  date_bale_produced: today(),
  worker_name: "Ali",
  scan_id: null,
  scanned_at: null,
  ...overrides,
});
const unknown = {
  article_code: null,
  product_name: null,
  weight_kg: null,
  date_bale_produced: null,
  worker_name: null,
};

const open = (bales: object[], api?: RenderPageOptions["api"]) =>
  renderPage(<DailyScan />, {
    appMode: "factory",
    api: (fake) => {
      fake.get(SCANS, bales);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });

describe("Daily Scan", () => {
  it("sends nothing for a blank code", async () => {
    const page = open([bale(1)]);
    await page.user.type(await screen.findByTestId("input-daily-scan-ref"), "   {Enter}");
    expect(screen.getByTestId("button-daily-scan-submit")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("exports scanned bales first, then the missing ones, with the day's total", async () => {
    const saved = captureDownloads();
    const page = open([
      bale(2, unknown),
      bale(1, { scan_id: 101, scanned_at: `${today()}T09:15:00Z` }),
      bale(3, { weight_kg: "49.5" }),
    ]);
    await screen.findByTestId("row-unscanned-bale-3");
    await page.user.click(screen.getByTestId("button-daily-scan-export"));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 4000 });
    expect(saved[0].name).toBe(`daily-scan-${today()}.xlsx`);
    const rows = Object.values(await readWorkbook(saved[0]))[0];
    const header = rows.findIndex((row) => row[1] === "Ref Code");
    const body = rows.slice(header + 1, header + 5).map((row) => [row[0], row[1], row[2], row[4], row[6], row[7]]);
    expect(body).toEqual([
      [1, "REF-1", "ART-1", 50.5, "Ali", "Scanned"],
      [2, "REF-2", null, null, null, "Missing"],
      [3, "REF-3", "ART-3", 49.5, "Ali", "Missing"],
      [null, "TOTAL", null, 100, null, "1/3 scanned"],
    ]);
  });

  it("has nothing to export on a day without bales", async () => {
    const saved = captureDownloads();
    const page = open([]);
    await screen.findByText(/^No bales produced on/);
    await page.user.click(screen.getByTestId("button-daily-scan-export"));
    expect(await screen.findByText("Nothing to export")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it("says the export failed when the file cannot be made", async () => {
    const saved = captureDownloads();
    const page = open([bale(1)]);
    await screen.findByTestId("row-unscanned-bale-1");
    URL.createObjectURL = () => {
      throw new Error("Storage is full");
    };
    await page.user.click(screen.getByTestId("button-daily-scan-export"));
    expect(await screen.findByText("Export failed", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText("Storage is full")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it("shows a deleted, sold, reserved and loading bale as what it is", async () => {
    open([
      bale(1, { status: "RESERVED_FOR_ORDER" }),
      bale(2, { is_deleted: true }),
      bale(3, { status: "SOLD" }),
      bale(4, { is_in_loading_order: true }),
      bale(5, { status: "QUARANTINE" }),
      bale(6),
    ]);
    const cells: Array<[number, string]> = [
      [1, "Reserved"],
      [2, "Deleted"],
      [3, "Sold"],
      [4, "Pending Loading"],
      [5, "QUARANTINE"],
      [6, "In Stock"],
    ];
    await screen.findByTestId("row-unscanned-bale-6");
    for (const [id, label] of cells) expect(screen.getByTestId(`row-unscanned-bale-${id}`)).toHaveTextContent(label);
    const order = screen.getAllByTestId(/^row-unscanned-bale-/).map((row) => row.getAttribute("data-testid"));
    expect(order).toEqual([6, 1, 5, 2, 3, 4].map((id) => `row-unscanned-bale-${id}`));
  });

  it("reports a refused scan that came without a reason", async () => {
    const page = open([bale(1)], (api) => api.post(SCANS, respond(500, {})));
    await page.user.type(await screen.findByTestId("input-daily-scan-ref"), "REF-1{Enter}");
    await waitFor(() => expect(page.sent("POST", SCANS)).toHaveLength(1));
    expect(await screen.findByText(/500|Failed to record scan/)).toBeInTheDocument();
    expect(screen.getByTestId("row-unscanned-bale-1")).toBeInTheDocument();
  });
});
