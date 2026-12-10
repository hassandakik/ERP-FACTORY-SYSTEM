import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import ProductionSummary from "@/pages/factory/production-summary/ProductionSummary";
import { readFromBuffer } from "@/lib/excelHelper";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { respond, type FakeResponse } from "../../fakeApi";
import { renderPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);

// Only the clock is fixed (Friday 4 Dec 2026), so "today", "this week" (from Monday 30 Nov) and
// "this month" are deterministic; promises and query timers stay real.
beforeEach(() => {
  downloads.downloadBlob.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 4, 15, 0));
});
afterEach(() => vi.useRealTimers());

const bale = (day: Date, weightKg: string | null) => ({ bale: { createdAt: day.toISOString(), weightKg } });
const BALES = [
  bale(new Date(2026, 11, 4, 9), "100.5"),
  bale(new Date(2026, 11, 2, 11), "90"),
  bale(new Date(2026, 10, 30, 8), "80"),
  bale(new Date(2026, 10, 10, 8), "70"),
  bale(new Date(2026, 10, 9, 8), null),
];
const BATCHES = [
  { id: 1, batchCode: "MB-1", name: "Morning blend", status: "ACTIVE", totalWeightKg: "2000", usedKg: "1500" },
  { id: 2, batchCode: "MB-2", name: null, status: "ACTIVE", totalWeightKg: "1000", usedKg: "1200" },
  { id: 3, batchCode: "MB-3", name: "Closed blend", status: "CLOSED", totalWeightKg: "500", usedKg: "500" },
];
const RAW_STOCK = [
  { id: 5, containerNumber: "MSCU-1", receivedKg: "12000", usedKg: "4500", remainingKg: "7500", costPerKg: "0.85" },
  { id: 6, containerNumber: "ZERO-2", receivedKg: "500", usedKg: "500", remainingKg: "0", costPerKg: "1.1" },
];

type Sources = { bales?: FakeResponse | object[]; batches?: FakeResponse | object[]; api?: RenderPageOptions["api"] };

function openSummary({ bales = BALES, batches = BATCHES, api }: Sources = {}) {
  return renderPage(<ProductionSummary />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (fake) => {
      fake
        .get("/api/factory/bales", bales)
        .get("/api/factory/mix-batches", batches)
        .get("/api/factory/raw-stock", RAW_STOCK)
        .get("/api/excel-export/appearance", { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" });
      api?.(fake);
    },
  });
}

const rowText = (testId: string) =>
  [...screen.getByTestId(testId).querySelectorAll("td")].map((cell) => cell.textContent);

describe("Production summary", () => {
  it("totals bales and weight overall, today, this week and this month", async () => {
    openSummary();
    expect(await screen.findByTestId("text-total-bales")).toHaveTextContent("5");
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("340.5 kg");
    expect(screen.getByTestId("text-today-bales")).toHaveTextContent("1");
    expect(screen.getByTestId("text-today-weight")).toHaveTextContent("100.5 kg");
    expect(screen.getByTestId("text-week-bales")).toHaveTextContent("3");
    expect(screen.getByTestId("text-week-weight")).toHaveTextContent("270.5 kg");
    expect(screen.getByTestId("text-month-bales")).toHaveTextContent("2");
    expect(screen.getByTestId("text-month-weight")).toHaveTextContent("190.5 kg");
  });

  it("shows utilisation of active batches only, capped at 100%", async () => {
    openSummary();
    expect(await screen.findByTestId("text-active-batches")).toHaveTextContent("2");
    expect(rowText("row-batch-util-1")).toEqual(["Morning blend", "2,000", "1,500", "500", "75%"]);
    expect(rowText("row-batch-util-2")).toEqual(["MB-2", "1,000", "1,200", "-200", "100%"]);
    expect(screen.queryByTestId("row-batch-util-3")).not.toBeInTheDocument();
  });

  it("lists raw stock by container with the available total", async () => {
    openSummary();
    expect(await screen.findByTestId("text-raw-stock-available")).toHaveTextContent("7,500 kg");
    expect(rowText("row-raw-stock-5")).toEqual(["MSCU-1", "12,000", "4,500", "7,500", "$0.8500"]);
    expect(rowText("row-raw-stock-6")).toEqual(["ZERO-2", "500", "500", "0", "$1.1000"]);
  });

  it("shows empty states when nothing has been produced", async () => {
    openSummary({ bales: [], batches: [] });
    expect(await screen.findByTestId("text-no-production-today")).toHaveTextContent("No production today");
    expect(screen.getByTestId("text-no-active-batches")).toHaveTextContent("No active batches");
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("0 kg");
  });

  it("offers to try again when a source fails, and recovers", async () => {
    const page = openSummary({ batches: respond(500, { message: "down" }) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get("/api/factory/mix-batches", BATCHES);
    await page.user.click(retry);
    expect(await screen.findByTestId("row-batch-util-1")).toBeInTheDocument();
  });

  it("exports batch utilisation and raw stock sheets", async () => {
    const page = openSummary();
    await screen.findByTestId("row-batch-util-1");
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob] = downloads.downloadBlob.mock.calls[0] as [Blob, string];
    const book = await readFromBuffer(await blob.arrayBuffer());
    const sheetRows = (index: number, first: string) => {
      const values: unknown[][] = [];
      book.worksheets[index].eachRow((row) => values.push((row.values as unknown[]).slice(1)));
      return values.slice(values.findIndex((row) => row[0] === first));
    };
    expect(sheetRows(0, "Batch")).toEqual([
      ["Batch", "Total (kg)", "Used (kg)", "Remaining (kg)", "Utilization"],
      ["Morning blend", 2000, 1500, 500, "75%"],
      ["MB-2", 1000, 1200, -200, "100%"],
    ]);
    expect(book.worksheets[1].name).toBe("Raw Stock Status");
    expect(sheetRows(1, "Container")).toEqual([
      ["Container", "Received (kg)", "Used (kg)", "Remaining (kg)", "Cost/kg"],
      ["MSCU-1", 12000, 4500, 7500, 0.85],
      ["ZERO-2", 500, 500, 0, 1.1],
    ]);
  });
});
