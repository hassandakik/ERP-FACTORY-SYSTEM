import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { readFromBuffer } from "@/lib/excelHelper";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import type { MonthlyProductionExportBale } from "@/pages/factory/monthly-production-matrix/monthlyProductionWorkbookDrilldown";
import { respond } from "../../fakeApi";
import { openMatrix } from "./monthlyProductionFixtures";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const appearance = { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" };
const exportBale = (baleId: number, productId: number, month: string): MonthlyProductionExportBale => ({
  baleId,
  productId,
  month,
  workerId: 7,
  workerName: "Amos Banda",
  referenceNumber: `REF-${baleId}`,
  baleCode: `BL-${baleId}`,
  date: `${month}-03`,
  productName: productId === 1 ? "Summer Mix A" : "Winter Coats",
  weightKg: "90",
  status: "IN_STOCK",
  category: "Summer",
  grade: "A",
  locationName: "Main Store",
});

async function lastDownload() {
  await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
  return downloads.downloadBlob.mock.calls[0] as [Blob, string];
}

describe("Monthly production exports", () => {
  it("writes the visible matrix rows to CSV", async () => {
    const page = openMatrix();
    await screen.findByTestId("move-matrix-item-2");
    await page.user.click(screen.getByTestId("export-monthly-production-csv"));
    const [blob, name] = await lastDownload();
    expect(name).toMatch(/^factory-monthly-production_\d{4}-\d{2}-\d{2}\.csv$/);
    expect((await blob.text()).replace("﻿", "").split("\r\n")).toEqual([
      '"Article code","Item","Category","Oct 2026","Nov 2026","Total"',
      '"WIN-B","Winter Coats","Winter","1200","0","1200"',
      '"SUM-A","Summer Mix A","Summer","40","25","65"',
      '"WIP-1","Cotton Wipers","Wipers","0","5","5"',
    ]);
  });

  it("builds the Excel matrix from every page of exported bales", async () => {
    const page = openMatrix({
      api: (api) =>
        api
          .get("/api/excel-export/appearance", appearance)
          .get("/api/factory/monthly-production-matrix/export-bales", ({ query }) =>
            query.get("page") === "1"
              ? { bales: [exportBale(1, 1, "2026-10"), exportBale(2, 1, "2026-10")], hasMore: true, page: 1 }
              : { bales: [exportBale(3, 2, "2026-11")], hasMore: false, page: 2 }
          ),
    });
    await screen.findByTestId("move-matrix-item-2");
    await page.user.click(screen.getByTestId("export-monthly-production-excel"));
    const [blob] = await lastDownload();
    expect(await screen.findByText("Excel workbook exported")).toBeInTheDocument();
    expect(
      page.api
        .callsTo("GET", "/api/factory/monthly-production-matrix/export-bales")
        .map((call) => Object.fromEntries(call.query))
    ).toEqual([
      { productIds: "2,1,3", months: "2026-10,2026-11", page: "1" },
      { productIds: "2,1,3", months: "2026-10,2026-11", page: "2" },
    ]);
    const sheet = (await readFromBuffer(await blob.arrayBuffer())).worksheets[0];
    const values: unknown[][] = [];
    sheet.eachRow((row) => values.push((row.values as unknown[]).slice(1)));
    const plain = values.map((row) =>
      row.map((cell) => (cell && typeof cell === "object" && "result" in cell ? cell.result : cell))
    );
    const winter = plain.find((row) => row.includes("Winter Coats"));
    const summer = plain.find((row) => row.includes("Summer Mix A"));
    // Counts come from the exported bales, not the cached matrix figures.
    expect(winter?.slice(-3)).toEqual([0, 1, 1]);
    expect(summer?.slice(-3)).toEqual([2, 0, 2]);
  });

  it("reports a failed bale download instead of writing a file", async () => {
    const page = openMatrix({
      api: (api) =>
        api.get(
          "/api/factory/monthly-production-matrix/export-bales",
          respond(500, { message: "Bale query timed out" })
        ),
    });
    await screen.findByTestId("move-matrix-item-2");
    await page.user.click(screen.getByTestId("export-monthly-production-excel"));
    expect(await screen.findByText("Bale query timed out")).toBeInTheDocument();
    expect(downloads.downloadBlob).not.toHaveBeenCalled();
  });

  it("cancels the export when a page comes back incomplete", async () => {
    const page = openMatrix({
      api: (api) =>
        api.get("/api/factory/monthly-production-matrix/export-bales", { bales: [], hasMore: true, page: 1 }),
    });
    await screen.findByTestId("move-matrix-item-2");
    await page.user.click(screen.getByTestId("export-monthly-production-excel"));
    expect(
      await screen.findByText("Incomplete production details returned; Excel export cancelled.")
    ).toBeInTheDocument();
    expect(downloads.downloadBlob).not.toHaveBeenCalled();
  });
});

describe("Monthly production on a phone", () => {
  const width = window.innerWidth;
  beforeEach(() => {
    window.innerWidth = 390;
  });
  afterEach(() => {
    window.innerWidth = width;
  });

  it("shows one card per item with month counts that open the worker breakdown", async () => {
    const page = openMatrix();
    const card = await screen.findByTestId("monthly-matrix-mobile-item-1");
    expect(within(screen.getByTestId("monthly-matrix-mobile")).getByText("1,270 bales")).toBeInTheDocument();
    expect(within(card).getByTestId("monthly-matrix-mobile-total-1")).toHaveTextContent("65bales");
    expect(within(card).getByTestId("monthly-matrix-mobile-month-1-2026-11")).toHaveTextContent("Nov 202625");
    expect(screen.getByTestId("monthly-matrix-mobile-month-3-2026-10")).toBeDisabled();
    await page.user.click(within(card).getByTestId("monthly-matrix-mobile-month-1-2026-11"));
    expect(page.path()).toBe("/factory/monthly-production-matrix/1/workers?months=2026-11");
  });

  it("opens the move dialog from a card", async () => {
    const page = openMatrix();
    await page.user.click(await screen.findByTestId("monthly-matrix-mobile-move-3"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Current row: 3 / 3.");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
