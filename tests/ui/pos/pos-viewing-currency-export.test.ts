import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportDetailedWorkbook, exportInventoryWorkbook } from "@/pages/pos/hooks/usePosSaleExports";
import type { SaleRow, APIInventoryItem, Location } from "@/pages/pos/pos-components/posTypes";
import { createUsdReportProjection } from "@/lib/usdReportProjection";

const mocked = vi.hoisted(() => ({ exportWorkbook: vi.fn() }));
vi.mock("@/lib/operationalExcelExport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/operationalExcelExport")>()),
  exportOperationalWorkbook: mocked.exportWorkbook,
}));

const row: SaleRow = {
  id: "r",
  itemName: "Item",
  stockItemId: 1,
  quantity: 2,
  rate: 2080,
  rateUSD: 100,
  amount: 4160,
  configuredPrice: 90,
};
beforeEach(() => mocked.exportWorkbook.mockClear());

describe("POS viewing currency exports", () => {
  it("exports numeric Kwacha sales and signed profit at the displayed rate", async () => {
    await exportDetailedWorkbook([row, { ...row, configuredPrice: 110 }], true, "ZMW", 20.8);
    const sheet = mocked.exportWorkbook.mock.calls[0][0].sheets[0];
    expect(sheet.rows[0]).toMatchObject({
      "Rate (ZMW)": 2080,
      Amount: 4160,
      "P/L per unit (ZMW)": 208,
      "Total P/L (ZMW)": 416,
    });
    expect(sheet.rows[1]["Total P/L (ZMW)"]).toBe(-416);
    expect(
      sheet.columns.find((column: { key: string }) => column.key === "Rate (ZMW)").numberFormatOptions.currencyCode
    ).toBe("ZMW");
    expect(sheet.rows[0]).not.toHaveProperty("Rate (USD)");
  });

  it("preserves the financial permission boundary and does not manufacture a rate", async () => {
    await exportDetailedWorkbook([row], false, "ZMW", 20.8);
    expect(
      Object.keys(mocked.exportWorkbook.mock.calls[0][0].sheets[0].rows[0]).some((key) => key.includes("P/L"))
    ).toBe(false);
    await exportDetailedWorkbook([row], true, "ZMW", null);
    expect(mocked.exportWorkbook.mock.calls[1][0].sheets[0].rows[0]["Total P/L (USD)"]).toBe(20);
  });

  it("projects authorized inventory costs, but never quantities, for Mali", async () => {
    const projection = createUsdReportProjection({
      baseCurrency: "CFA",
      displayCurrency: "USD",
      selectedCurrency: "CFA",
      exchangeRate: 600,
    });
    const inventory = [
      { stockItemCode: "I", quantity: "2", averageRate: "10", totalValue: "20" },
    ] as APIInventoryItem[];
    await exportInventoryWorkbook(inventory, { name: "Shop" } as Location, true, projection);
    const book = mocked.exportWorkbook.mock.calls[0][0];
    expect(book.currencyCode).toBe("CFA");
    expect(book.sheets[0].rows[0]).toMatchObject({
      "Stock Qty": 2,
      "Avg Rate (CFA)": 6000,
      "Total Value (CFA)": 12000,
    });
  });
});
