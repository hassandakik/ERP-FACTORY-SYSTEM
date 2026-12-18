/**
 * Stock On The Way Excel export: the workbook carries the filtered items,
 * their containers and the on-screen totals; costs only when the user may see
 * them; and a failed export is reported.
 */
import { defined } from "@shared/defined";
import type ExcelJS from "exceljs";
import { screen, waitFor } from "@testing-library/react";
import { openStockOtw } from "./stockOtwPage";

const exported = vi.hoisted(() => ({
  calls: [] as Array<{ workbook: ExcelJS.Workbook; fileName: string }>,
  fail: false,
}));
vi.mock("@/lib/excelHelper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/excelHelper")>()),
  writeFile: vi.fn(async (workbook: ExcelJS.Workbook, fileName: string) => {
    if (exported.fail) throw new Error("Disk full");
    exported.calls.push({ workbook, fileName });
  }),
}));

beforeEach(() => {
  exported.calls = [];
  exported.fail = false;
});

function rowValues(sheet: ExcelJS.Worksheet, row: number): unknown[] {
  return (sheet.getRow(row).values as unknown[]).slice(1);
}

describe("Stock on the way export", () => {
  it("exports the filtered items with containers, rates and the filtered total", async () => {
    const page = openStockOtw();
    await page.user.type(await screen.findByTestId("input-search"), "denim");
    await waitFor(() => expect(screen.getByText("Total (1 items)", { selector: "td" })).toBeInTheDocument());
    await page.user.click(screen.getByTestId("button-export-excel"));

    await waitFor(() => expect(exported.calls).toHaveLength(1));
    expect(exported.calls[0].fileName).toMatch(/stock.otw.*\.xlsx$/i);
    const sheet = defined(
      exported.calls[0].workbook.getWorksheet("Stock OTW"),
      "...0].workbook.getWorksheet('Stock OTW')"
    );
    expect(sheet.getCell("A1").value).toBe("Stock On The Way");
    expect(sheet.getCell("A4").value).toBe(
      "2 containers OTW     |     1 unique item     |     Total qty: 20     |     Total value: $ 400"
    );
    expect(sheet.getCell("A5").value).toBe('Active filters: Search: "denim"');
    expect(rowValues(sheet, 7)).toEqual([
      "Item Name",
      "Grade",
      "Category",
      "Container #",
      "Supplier",
      "Quantity",
      "Rate",
      "Total Cost",
    ]);
    expect(rowValues(sheet, 8)).toEqual(["Denim Roll", "B", "Denim", "1 container", "Bolt", 20, undefined, 400]);
    expect(rowValues(sheet, 9)).toEqual(["    MSKU2", "", "", "MSKU2", "Bolt", 20, 20, 400]);
    expect(rowValues(sheet, 10)).toEqual(["Total — 1 items", "", "", "", "", 20, undefined, 400]);
    expect(page.writes()).toEqual([]);
  });

  it("leaves rates and costs out for a user whose costs are hidden", async () => {
    const page = openStockOtw({
      api: (api) =>
        api.get("/api/my-erp-pages", {
          fullAccess: false,
          pageKeys: [],
          hiddenErpCostFields: ["stock_rates", "container_costs"],
        }),
    });
    await screen.findByTestId("text-containers-count");
    expect(screen.queryByTestId("stock-otw-desktop-cost")).toBeNull();
    expect(screen.queryByTestId("text-summary-value")).toBeNull();
    expect(screen.queryByText("$ 1,600")).toBeNull();
    await page.user.click(screen.getByTestId("button-export-excel"));

    await waitFor(() => expect(exported.calls).toHaveLength(1));
    const sheet = defined(
      exported.calls[0].workbook.getWorksheet("Stock OTW"),
      "...0].workbook.getWorksheet('Stock OTW')"
    );
    expect(sheet.getCell("A4").value).toBe("2 containers OTW     |     2 unique items     |     Total qty: 170");
    expect(rowValues(sheet, 7)).toEqual(["Item Name", "Grade", "Category", "Container #", "Supplier", "Quantity"]);
    expect(rowValues(sheet, 8)).toEqual(["Cotton Bale", "A", "Fabric", "2 containers", "Acme, Bolt", 150]);
  });

  it("reports a failed export", async () => {
    exported.fail = true;
    const page = openStockOtw();
    await screen.findByTestId("text-containers-count");
    await page.user.click(screen.getByTestId("button-export-excel"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(screen.getByText("Disk full")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("button-export-excel")).toBeEnabled());
  });
});
