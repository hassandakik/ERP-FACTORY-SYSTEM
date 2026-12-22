import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { buildRefSacReportWorkbook } from "../server/services/factory/refSacReportWorkbook";
import type { RefSacStockMeasure, RefSacStockReport } from "@shared/factoryRefSacReportMath";

const measure = (over: Partial<RefSacStockMeasure> = {}): RefSacStockMeasure => ({
  masterCount: 2,
  openMasterCount: 1,
  originalKg: "100.000",
  remainingKg: "40.000",
  availableCount: 3,
  availableKg: "30.000",
  soldCount: 2,
  soldKg: "30.000",
  voidedCount: 0,
  physicalKg: "70.000",
  availableSellingUsd: "45.50",
  nonUsdAvailableCount: 0,
  ...over,
});

function report(over: Partial<RefSacStockReport> = {}): RefSacStockReport {
  return {
    companyId: 1,
    locationId: null,
    priceVisible: true,
    stock: [
      { ...measure(), productId: 1, productName: "Rags", articleCode: "ART", locationId: 2, locationName: "Yard" },
      {
        ...measure({ originalKg: "1234567890123456.789", availableSellingUsd: null }),
        productId: 2,
        productName: "Mix",
        articleCode: "MIX",
        locationId: 2,
        locationName: "Yard",
      },
    ],
    totals: measure(),
    sales: [
      {
        saleId: 1,
        saleNumber: "S-1",
        date: "2026-05-01",
        locationName: "Yard",
        customerName: "C",
        paymentType: "cash",
        status: "completed",
        sackCount: 2,
        kg: "20.000",
        refSacRevenueUsd: "30.00",
        wholeSaleUsd: "30.00",
        wholeLineTotalUsd: "30.00",
        daybookUsd: "30.00",
        voucherRevenueUsd: "30.00",
        receiptNumber: "R-1",
        reconciliation: "matched",
      },
    ],
    salesSummary: {
      completedCount: 1,
      completedKg: "20.000",
      completedRevenueUsd: "30.00",
      reversedCount: 0,
      reversedKg: "0.000",
      reversedRevenueUsd: "0.00",
      reviewSaleCount: 0,
    },
    salesExcludedByContainer: false,
    ...over,
  };
}

async function read(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toArrayBuffer(buffer));
  return workbook;
}

describe("buildRefSacReportWorkbook", () => {
  it("writes stock, sales, summary and basis sheets with prices when visible", async () => {
    const workbook = await read(await buildRefSacReportWorkbook(report()));
    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      "Independent Stock",
      "REF SAC POS Sales",
      "Sales Summary",
      "Basis",
    ]);
    const stock = workbook.getWorksheet("Independent Stock");
    expect(stock?.getRow(1).getCell(15).value).toBe("Available selling value (USD)");
    expect(stock?.getRow(2).getCell(6).value).toBe(100);
    expect(stock?.getRow(3).getCell(6).value).toBe("1234567890123456.789");
    expect(stock?.getRow(3).getCell(15).value).toBeNull();
    expect(stock?.getRow(4).getCell(1).value).toBe("TOTAL");
    expect(workbook.getWorksheet("REF SAC POS Sales")?.getRow(1).cellCount).toBe(15);
    expect(workbook.getWorksheet("Sales Summary")?.getRow(4).getCell(1).value).toBe(
      "Sales needing reconciliation review"
    );
    expect(workbook.getWorksheet("Basis")?.getRow(7).getCell(2).value).toBe("No container filter applied.");
  });

  it("omits prices when hidden and explains a container-filtered report without sales", async () => {
    const hidden = await read(
      await buildRefSacReportWorkbook(report({ priceVisible: false, totals: measure({ availableSellingUsd: null }) }))
    );
    expect(hidden.getWorksheet("Independent Stock")?.getRow(1).cellCount).toBe(14);
    expect(hidden.getWorksheet("REF SAC POS Sales")?.getRow(1).cellCount).toBe(8);
    expect(hidden.getWorksheet("Sales Summary")?.rowCount).toBe(3);

    const noSales = await read(
      await buildRefSacReportWorkbook(
        report({ salesSummary: null, sales: [], salesExcludedByContainer: true, stock: [] })
      )
    );
    expect(noSales.worksheets.map((s) => s.name)).toEqual(["Independent Stock", "Basis"]);
    expect(noSales.getWorksheet("Basis")?.getRow(7).getCell(2).value).toMatch(/excluded/);
  });
});
