/**
 * Pressing hourly KG targets header: changing the day and refreshing send the
 * exact requests, and the Excel export carries each hour's target and every
 * worker's KG / target / result as the table judges them.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import ExcelJS from "exceljs";
import { vi } from "vitest";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import PressingHourlyTargets from "@/pages/factory/bale-stock-entry/PressingHourlyTargets";
import type { PressingHourlySnapshot } from "@/pages/factory/pressing-scanner/pressingHourlyKpi";
import { renderPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const ENDPOINT = "/api/factory/pressing-machines/report/hourly-targets";
const APPEARANCE = { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" };

// 09 Nov 2026, Beirut is UTC+2: 06:00Z is the 08:00 hour; "now" is 10:30 Beirut.
const snapshot: PressingHourlySnapshot = {
  day: "2026-11-09",
  serverNow: "2026-11-09T08:30:00.000Z",
  canEdit: false,
  workers: [
    { userId: "p1", slot: "P1", name: "Sami", targetKgPerHour: 850 },
    { userId: "p2", slot: "P2", name: "Rami", targetKgPerHour: 850 },
  ],
  hours: [
    { hourStart: "2026-11-09T06:00:00.000Z", userId: "p1", kg: "950", bales: 20 },
    { hourStart: "2026-11-09T07:00:00.000Z", userId: "p1", kg: "850", bales: 18 },
    { hourStart: "2026-11-09T07:00:00.000Z", userId: "p2", kg: "400", bales: 9 },
    { hourStart: "2026-11-09T08:00:00.000Z", userId: "p1", kg: "300", bales: 6 },
    { hourStart: "2026-11-09T09:00:00.000Z", userId: "p1", kg: "0", bales: 0 },
    { hourStart: "2026-11-09T10:00:00.000Z", userId: "p1", kg: "0", bales: 0 },
  ],
  hourlyTargetsKg: { "8": 900, "12": 0 },
  scheduledWorkday: true,
};

function open(data: PressingHourlySnapshot) {
  return renderPage(<PressingHourlyTargets active companyId={1} serverToday="2026-11-09" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (api) => api.get(ENDPOINT, data).get("/api/excel-export/appearance", APPEARANCE),
  });
}

async function exportRows(page: ReturnType<typeof open>): Promise<unknown[][]> {
  await page.user.click(await screen.findByRole("button", { name: "Export" }));
  await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
  await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1), { timeout: 4000 });
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await (downloads.downloadBlob.mock.calls[0][0] as Blob).arrayBuffer());
  const rows = book.worksheets[0].getSheetValues() as unknown[][];
  const header = rows.findIndex((row) => row?.[1] === "Hour (Beirut)");
  return rows.slice(header).map((row) => row.slice(1));
}

describe("Pressing hourly targets — header and export", () => {
  it("loads another day and refreshes it", async () => {
    const page = open(snapshot);
    const date = await screen.findByLabelText("Hourly target date");
    expect(date).toHaveAttribute("max", "2026-11-09");
    await waitFor(() => expect(date).toHaveValue("2026-11-09"));
    // Set whole, like the native picker: a typed "-" steps the day.
    fireEvent.change(date, { target: { value: "2026-11-07" } });
    await waitFor(() =>
      expect(page.api.callsTo("GET", ENDPOINT).some((c) => c.query.get("day") === "2026-11-07")).toBe(true)
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh hourly targets" })).toBeEnabled());
    const before = page.api.callsTo("GET", ENDPOINT).length;
    await page.user.click(screen.getByRole("button", { name: "Refresh hourly targets" }));
    await waitFor(() => expect(page.api.callsTo("GET", ENDPOINT).length).toBe(before + 1));
  });

  it("exports each hour's target and every worker's KG, target and result", async () => {
    const page = open(snapshot);
    const rows = await exportRows(page);
    expect(rows[0]).toEqual([
      "Hour (Beirut)",
      "Target (per worker)",
      "Sami KG",
      "Sami Target KG",
      "Sami Result",
      "Rami KG",
      "Rami Target KG",
      "Rami Result",
    ]);
    const body = rows
      .slice(1, 6)
      .map(([hour, target, ...cells]) => [String(hour).slice(0, 5), target ?? null, ...cells]);
    expect(body.map((row) => row.slice(0, 2))).toEqual([
      ["12:00", 0],
      ["11:00", null],
      ["10:00", null],
      ["09:00", null],
      ["08:00", 900],
    ]);
    expect(body[0].slice(2, 5)).toEqual([0, 0, "No target"]);
    expect(body[2].slice(2, 5)).toEqual([300, 850, "In progress"]);
    expect(body[3].slice(2, 8)).toEqual([850, 850, "Target met", 400, 850, "Below target"]);
    expect(body[4].slice(2, 8)).toEqual([950, 900, "Above target", 0, 900, "No scans"]);
    expect(body[1].slice(2, 5)).toEqual([0, 850, "Upcoming"]);
  });

  it("marks every hour of a day off without a target", async () => {
    const page = open({ ...snapshot, hourlyTargetsKg: {}, scheduledWorkday: false });
    const rows = await exportRows(page);
    expect(rows[1].slice(2, 5)).toEqual([0, undefined, "Day off"]);
  });
});
