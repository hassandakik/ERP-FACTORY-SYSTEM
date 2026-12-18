import { defined } from "@shared/defined";
import ExcelJS from "exceljs";
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useFactoryStockAllocationV5Model } from "@/pages/factory/factorystockallocationv5/useFactoryStockAllocationV5Model";

const io = vi.hoisted(() => ({ fetchAll: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/v5AllocationPaginationClient", () => ({ fetchAllV5AllocationData: io.fetchAll }));
vi.mock("@/lib/excelHelper", () => ({ writeFile: io.save }));
vi.mock("@/pages/factory/factorystockallocationv5/useFactoryStockAllocationV5Rows", () => ({
  isGarbageOrWipers: () => false,
  useFactoryStockAllocationV5Rows: () => ({
    hs: {
      searchQuery: "blue",
      debouncedSearch: "old search",
      categoryFilter: ["Shirts"],
      showNegativeOnly: true,
      showGarbageWipers: true,
      exportIncludeNegative: true,
      setExportDialogOpen: vi.fn(),
    },
  }),
}));

it("downloads the full filtered allocation with matching totals, search metadata and negative styling", async () => {
  const match = {
    articleCode: "B1",
    productName: "Blue shirt",
    categoryName: "Shirts",
    stockAvailable: 3,
    expectedToLoad: 5,
    totalLoaded: 0,
    freeToPromise: -2,
  };
  io.fetchAll.mockResolvedValue({
    rows: [
      match,
      { ...match, articleCode: "B2", freeToPromise: -3 },
      { ...match, productName: "Red shirt" },
      { ...match, categoryName: "Sacks" },
      { ...match, freeToPromise: 1 },
    ],
  });
  const { result } = renderHook(useFactoryStockAllocationV5Model);
  await result.current.handleExportExcel();
  expect(io.fetchAll.mock.calls[0][0].get("search")).toBe("blue");
  const [workbook, filename] = io.save.mock.calls[0];
  expect(filename).toMatch(/^stock_allocation_\d{8}\.xlsx$/);
  const downloaded = new ExcelJS.Workbook();
  await downloaded.xlsx.load(await workbook.xlsx.writeBuffer());
  const sheet = defined(downloaded.getWorksheet("Stock Allocation"), "...aded.getWorksheet('Stock Allocation')");
  expect(sheet.getCell("A6").value).toBe("B1");
  expect(sheet.getCell("A7").value).toBe("B2");
  expect(sheet.getCell("F6").fill).toMatchObject({ fgColor: { argb: "FFFEE2E2" } });
  expect(sheet.getCell("A8").value).toBe("TOTALS");
  expect(sheet.getCell("F8").value).toBe(-5);
  expect(JSON.stringify(sheet.getSheetValues())).toContain("blue");
});
