/**
 * Excel exports of the opening and closing stock screens: each workbook
 * carries the rows and the grand total the screen shows.
 */
import type ExcelJS from "exceljs";
import { screen, waitFor } from "@testing-library/react";
import OpeningStockSummary from "@/pages/OpeningStockSummary";
import OpeningStockDetail from "@/pages/opening-stock-detail/OpeningStockDetail";
import ClosingStockSummary from "@/pages/ClosingStockSummary";
import ClosingStockDetail from "@/pages/ClosingStockDetail";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { renderPage, type RenderedPage } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import { CLOSING_GROUP_ITEMS, CLOSING_SUMMARY, OPENING_GROUP_ITEMS, OPENING_SUMMARY } from "./stockPeriodFixtures";

const exported = vi.hoisted(() => ({ calls: [] as Array<{ workbook: ExcelJS.Workbook; fileName: string }> }));
vi.mock("@/lib/excelHelper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/excelHelper")>()),
  writeFile: vi.fn(async (workbook: ExcelJS.Workbook, fileName: string) => {
    exported.calls.push({ workbook, fileName });
  }),
}));

beforeEach(() => {
  exported.calls = [];
});

/** The company's saved Excel look, which every report export reads first. */
function withAppearance(register: (api: FakeApi) => void) {
  return (api: FakeApi) => {
    api.get("/api/excel-export/appearance", { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" });
    register(api);
  };
}

/** The cell values of the first row whose first cell is `label`. */
function rowStarting(label: string): unknown[] {
  const sheet = exported.calls[0].workbook.worksheets[0];
  let found: unknown[] | null = null;
  sheet.eachRow((row) => {
    const values = (row.values as unknown[]).slice(1);
    if (!found && values[0] === label) found = values;
  });
  if (!found) throw new Error(`No row starting with ${label}`);
  return found;
}

async function exportExcel(page: RenderedPage): Promise<void> {
  await page.user.click(await screen.findByTestId("button-export-menu"));
  await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
  await waitFor(() => expect(exported.calls).toHaveLength(1));
}

describe("Stock period exports", () => {
  it("exports the opening stock summary with blank zero cells and rate-weighted totals", async () => {
    const page = renderPage(<OpeningStockSummary />, {
      route: "/opening-stock",
      api: withAppearance((api) => api.get("/api/reports/opening-stock-summary", OPENING_SUMMARY)),
    });
    await screen.findByTestId("row-stock-group-5");
    await exportExcel(page);
    expect(exported.calls[0].fileName).toMatch(/opening.stock.summary.*\.xlsx$/i);
    expect(rowStarting("Fabrics")).toEqual(["Fabrics", 100, 10, 1000, 80, 12.5, 1000]);
    expect(rowStarting("Yarn")).toEqual(["Yarn", null, null, null, 20, 5, 100].map((v) => v ?? undefined));
    expect(rowStarting("Grand Total")).toEqual(["Grand Total", 100, 10, 1000, 100, 11, 1100]);
  });

  it("exports an opening stock group's items", async () => {
    const page = renderPage(<OpeningStockDetail />, {
      route: "/opening-stock/5?name=Fabrics",
      path: "/opening-stock/:groupId",
      api: withAppearance((api) => api.get("/api/reports/opening-stock-summary/:groupId/items", OPENING_GROUP_ITEMS)),
    });
    await screen.findByTestId("row-stock-item-11");
    await exportExcel(page);
    expect(rowStarting("Cotton Bale")).toEqual(["Cotton Bale", "BL", 60, 10, 600, 50, 12, 600]);
    expect(rowStarting("Grand Total")).toEqual(["Grand Total", "BL", 60, 10, 600, 80, 12.5625, 1005]);
  });

  it("exports the closing stock summary for the period", async () => {
    const page = renderPage(<ClosingStockSummary />, {
      route: "/closing-stock-summary",
      api: withAppearance((api) => api.get("/api/reports/closing-stock-summary", CLOSING_SUMMARY)),
    });
    await screen.findByTestId("row-stock-group-5");
    await exportExcel(page);
    expect(rowStarting("Fabrics")).toEqual(["Fabrics", 80, 12.5, 1000]);
    expect(rowStarting("Yarn")).toEqual(["Yarn", 20]);
    expect(rowStarting("Grand Total")).toEqual(["Grand Total", 100, 10, 1000]);
  });

  it("exports a closing stock group's items", async () => {
    const page = renderPage(<ClosingStockDetail />, {
      route: "/closing-stock/5?name=Fabrics",
      path: "/closing-stock/:groupId",
      api: withAppearance((api) => api.get("/api/reports/closing-stock-summary/:groupId/items", CLOSING_GROUP_ITEMS)),
    });
    await screen.findByTestId("row-stock-item-11");
    await exportExcel(page);
    expect(rowStarting("COT")).toEqual(["COT", "Cotton Bale", 50, 12, 600]);
    expect(rowStarting("Total")).toEqual(["Total", undefined, 80, 12.5625, 1005]);
    expect(page.writes()).toEqual([]);
  });
});
