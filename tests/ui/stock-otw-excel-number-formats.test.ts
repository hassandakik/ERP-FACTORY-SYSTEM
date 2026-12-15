import { defined } from "@shared/defined";
import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";

const writes = vi.hoisted(() => vi.fn());
vi.mock("@/lib/excelHelper", async () => ({
  ExcelJS: (await import("exceljs")).default,
  writeFile: writes,
}));

import { exportStockOtwExcel } from "../../client/src/pages/stockotw/exportStockOtwExcel";

describe("Stock OTW number formats", () => {
  it("preserves native amounts and formats rate, quantity and totals on XLSX round-trip", async () => {
    await exportStockOtwExcel({
      filteredItems: [
        {
          stockItemName: "Cotton",
          gradeName: null,
          categoryName: null,
          totalQuantity: 600,
          totalCost: 75,
          containerCount: 1,
          containers: [{ containerNumber: "00123", quantity: 600, cost: 75, rate: 0.125, supplierName: "Supplier" }],
        },
      ],
      otwContainerCount: 1,
      totalQuantity: 600,
      displayTotal: 75,
      canExportCosts: true,
      formatAmount: (amount) => "$" + amount.toFixed(2),
      searchTerm: "",
      selectedGrade: "all",
      selectedCategory: [],
      selectedSupplier: [],
    });
    expect(writes).toHaveBeenCalledTimes(1);
    const workbook = writes.mock.calls[0][0] as ExcelJS.Workbook;
    const restored = new ExcelJS.Workbook();
    await restored.xlsx.load(await workbook.xlsx.writeBuffer());
    const ws = defined(restored.getWorksheet("Stock OTW"), "restored.getWorksheet('Stock OTW')");
    expect(ws.getCell("D9").value).toBe("00123");
    expect(ws.getCell("F9").value).toBe(600);
    expect(ws.getCell("F9").numFmt).toContain("0.0##");
    expect(ws.getCell("G9").value).toBe(0.125);
    expect(ws.getCell("G9").numFmt).toContain('"$"#,##0.00##');
    expect(ws.getCell("H8").value).toBe(75);
    expect(ws.getCell("H9").value).toBe(75);
    expect(ws.getCell("H10").value).toBe(75);
    expect(ws.getCell("H10").numFmt).toBe(ws.getCell("H9").numFmt);
    expect(ws.getCell("H10").numFmt).toContain('"$"');
  });
});
