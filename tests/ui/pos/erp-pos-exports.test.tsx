/** ERP POS header menu: the summary, detailed and inventory workbooks, and the stock report. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { captureDownloads, EXCEL_APPEARANCE, sheetRows } from "../excelDownloads";
import type { RenderedPage } from "../pageHarness";
import { openErpPos, pickItem, setCell } from "./erpPosPage";

const downloads = captureDownloads();

const openShop = () =>
  openErpPos({
    api: (api) => {
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
    },
  });

async function choose(page: RenderedPage, name: string) {
  await page.user.click(await screen.findByTestId("button-pos-options"));
  await page.user.click(await screen.findByRole("menuitem", { name }));
}
async function riceLine(page: RenderedPage) {
  await pickItem(page, 0, "Rice");
  await setCell(page, "Qty, line 1", "2");
  await setCell(page, "Rate, line 1", "35");
}
/** The table under its header row. */
function table(rows: unknown[][], firstHeader: string) {
  const start = rows.findIndex((row) => row[0] === firstHeader);
  return rows.slice(start, start + 2);
}

describe("ERP POS exports", () => {
  it("has nothing to export before an item is added", async () => {
    const page = openShop();
    await choose(page, "Summary Export");
    expect(await screen.findByText("Nothing to export")).toBeInTheDocument();
    await choose(page, "Detailed Export");
    await waitFor(() => expect(screen.getAllByText("Add items first.").length).toBeGreaterThan(0));
    expect(downloads.files).toEqual([]);
  });

  it("exports the sale as a summary and with profit per line", async () => {
    const page = openShop();
    await riceLine(page);
    await choose(page, "Summary Export");
    const summary = await downloads.workbook(1);
    expect(summary.name).toBe("POS_Summary_2026-06-15.xlsx");
    expect(table(sheetRows(summary.workbook.getWorksheet("Summary")), "#")).toEqual([
      ["#", "Item", "Qty", "Rate", "Amount"],
      [1, "Rice 25kg", 2, 35, 70],
    ]);
    await choose(page, "Detailed Export");
    const detailed = await downloads.workbook(2);
    expect(detailed.name).toBe("POS_Detailed_2026-06-15.xlsx");
    expect(table(sheetRows(detailed.workbook.getWorksheet("Detailed")), "#")).toEqual([
      ["#", "Code", "Item", "Qty", "Rate (USD)", "Amount", "P/L per unit (USD)", "Total P/L (USD)"],
      [1, "C1", "Rice 25kg", 2, 35, 70, 5, 10],
    ]);
  });

  it("exports the shop's stock with its value", async () => {
    const page = openShop();
    await screen.findByRole("combobox", { name: "Item, line 1" });
    await choose(page, "Export Inventory");
    const { name, workbook } = await downloads.workbook();
    expect(name).toBe("Inventory_Market_Shop_2026-06-15.xlsx");
    expect(table(sheetRows(workbook.getWorksheet("Inventory")), "Code")).toEqual([
      ["Code", "Item Name", "UOM", "Stock Qty", "Avg Rate (USD)", "Total Value (USD)", "Group"],
      ["C1", "Rice 25kg", "PCS", 40, 10, 0, null],
    ]);
  });

  it("opens the stock report with the shop's quantities", async () => {
    const page = openShop();
    await screen.findByRole("combobox", { name: "Item, line 1" });
    await page.user.click(await screen.findByTestId("button-pos-stock-report"));
    const report = await screen.findByRole("alertdialog", { name: "Location Stock Report" });
    expect(within(report).getByText("Rice 25kg")).toBeInTheDocument();
    expect(within(report).getByText("Sugar 50kg")).toBeInTheDocument();
  });
});
