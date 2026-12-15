/**
 * Pure checks of the no-cost Dispatch close workbook. Every value here is a
 * disposable fixture: nothing is closed, fetched, downloaded or sent.
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildUniversalExcelWorkbook } from "@shared/universal-excel/engine";
import {
  buildDispatchCloseManifestSpec,
  parseDispatchClosureTarget,
  type DispatchClosureTarget,
} from "@/pages/factory/loading-dispatch/dispatchCloseManifestWorkbook";
import type { Report } from "@/pages/factory/loading-dispatch/useFactoryLoadingDispatchReportStateTypes";

/** A worksheet row's cell values from column A (ExcelJS rows start at index 1). */
function cells(sheet: ExcelJS.Worksheet, row: number): unknown[] {
  return Array.from({ length: sheet.columnCount }, (_, i) => sheet.getRow(row).getCell(i + 1).value ?? undefined);
}

const scope = { companyId: 1, orderId: 42, dispatchId: 7 };
const target: DispatchClosureTarget = { ...scope, closureId: "91", revision: 2 };

type Scan = Record<string, unknown>;

function scanFixture(overrides: Scan = {}): Scan {
  return {
    dispatchId: "7",
    baleId: 101,
    baleReference: "000123",
    productName: "Mixed shirts",
    weightKg: 50.5,
    cost: 83,
    sellingPrice: 99,
    destination: "Private address",
    ...overrides,
  };
}

function manifest(overrides: Record<string, unknown> = {}, scans: Scan[] | null = null): Report {
  const rows = scans ?? [
    scanFixture(),
    scanFixture({ baleId: 102, baleReference: "=000124", productName: " =1+1", weightKg: 49.625 }),
  ];
  return {
    source: "CLOSURE",
    loading: { orderId: 42, customerName: "Private customer" },
    trip: { id: "7", status: "CLOSED" },
    closure: { id: "91", revision: 2 },
    manifestAvailable: true,
    comparison: { summary: { verifiedBales: 2, verifiedWeightKg: 100.125 } },
    scans: rows,
    audit: [{ details: { note: "Private audit details", price: 222 } }],
    ...overrides,
  } as unknown as Report;
}

describe("parseDispatchClosureTarget", () => {
  it("accepts only a saved CLOSED revision for the selected company", () => {
    expect(parseDispatchClosureTarget(scope, { status: "CLOSED", revision: 2, closureId: "91" })).toEqual(target);
  });

  it.each([
    ["no company", { ...scope, companyId: null }, { status: "CLOSED", revision: 2, closureId: "91" }],
    ["a failed close", scope, { status: "OPEN", revision: 2, closureId: "91" }],
    ["a zero revision", scope, { status: "CLOSED", revision: 0, closureId: "91" }],
    ["a fractional revision", scope, { status: "CLOSED", revision: 1.5, closureId: "91" }],
    ["a non-numeric closure id", scope, { status: "CLOSED", revision: 2, closureId: "91abc" }],
    ["a zero-padded closure id", scope, { status: "CLOSED", revision: 2, closureId: "091" }],
    ["an unsafe closure id", scope, { status: "CLOSED", revision: 2, closureId: "9007199254740993" }],
  ])("offers no download for %s", (_case, closeScope, close) => {
    expect(parseDispatchClosureTarget(closeScope, close)).toBeNull();
  });
});

describe("buildDispatchCloseManifestSpec", () => {
  it("writes a four-column Dispatch sheet with literal barcodes, totals and no price or private fields", async () => {
    const spec = buildDispatchCloseManifestSpec(manifest(), target);
    const sheetSpec = spec.sheets[0];
    expect(spec.sheets).toHaveLength(1);
    expect(sheetSpec.kind === "table" && sheetSpec.columns.map((column) => column.key)).toEqual([
      "barcode",
      "item",
      "qty",
      "kg",
    ]);
    expect(JSON.stringify(spec)).not.toMatch(/private|customer|cost|price|audit|destination/i);

    const { workbook } = buildUniversalExcelWorkbook(spec);
    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(await workbook.xlsx.writeBuffer());
    const sheet = reloaded.worksheets[0];
    expect(reloaded.worksheets.map((ws) => ws.name)).toEqual(["Dispatch"]);
    expect(sheet.columnCount).toBe(4);
    expect(cells(sheet, 5)).toEqual(["Barcode", "Item Name", "Qty", "KG"]);
    expect(cells(sheet, 6)).toEqual(["000123", "Mixed shirts", 1, 50.5]);
    expect(sheet.getCell("A6").type).toBe(ExcelJS.ValueType.String);
    expect(cells(sheet, 7)).toEqual(["'=000124", "' =1+1", 1, 49.625]);
    expect(sheet.getCell("A7").type).toBe(ExcelJS.ValueType.String);
    expect(cells(sheet, 8)).toEqual([undefined, "TOTAL", 2, 100.125]);
  });

  it("counts a bale once when a historical anomaly repeated its scan", () => {
    const scans = [scanFixture({ weightKg: 1 }), scanFixture(), scanFixture({ baleId: 102, baleReference: "B2" })];
    const report = manifest({ comparison: { summary: { verifiedBales: 2, verifiedWeightKg: 101 } } }, scans);
    const sheetSpec = buildDispatchCloseManifestSpec(report, target).sheets[0];
    expect(sheetSpec.kind === "table" && sheetSpec.rows).toEqual([
      { barcode: "000123", item: "Mixed shirts", qty: 1, kg: 50.5 },
      { barcode: "B2", item: "Mixed shirts", qty: 1, kg: 50.5 },
    ]);
    expect(sheetSpec.kind === "table" && sheetSpec.footer).toEqual({ item: "TOTAL", qty: 2, kg: 101 });
  });

  const unavailable = "The exact closed dispatch manifest is unavailable.";
  const incomplete = "The saved manifest contains an incomplete bale record.";
  it.each([
    ["a live (unsigned) report", manifest({ source: "LIVE" }), unavailable],
    ["another order", manifest({ loading: { orderId: 43 } }), unavailable],
    ["another dispatch", manifest({ trip: { id: "8", status: "CLOSED" } }), unavailable],
    ["a reopened dispatch", manifest({ trip: { id: "7", status: "OPEN" } }), unavailable],
    ["another closure", manifest({ closure: { id: "92", revision: 2 } }), unavailable],
    ["a wrong revision", manifest({ closure: { id: "91", revision: 1 } }), unavailable],
    ["a manifest marked unavailable", manifest({ manifestAvailable: false }), unavailable],
    ["an empty manifest", manifest({}, []), unavailable],
    ["a scan from another dispatch", manifest({}, [scanFixture({ dispatchId: "8" })]), incomplete],
    ["a missing barcode", manifest({}, [scanFixture({ baleReference: "  " })]), incomplete],
    ["a missing item name", manifest({}, [scanFixture({ productName: null })]), incomplete],
    ["a negative weight", manifest({}, [scanFixture({ weightKg: -1 })]), incomplete],
    ["a non-numeric weight", manifest({}, [scanFixture({ weightKg: Number.NaN })]), incomplete],
    ["an invalid bale id", manifest({}, [scanFixture({ baleId: 0 })]), incomplete],
    [
      "a repeated barcode",
      manifest({}, [scanFixture(), scanFixture({ baleId: 102, baleReference: " 000123 " })]),
      "The saved manifest contains a repeated barcode.",
    ],
    ["an incomplete manifest", manifest({}, [scanFixture()]), "The saved manifest does not match the closure totals."],
    [
      "a weight mismatch",
      manifest({ comparison: { summary: { verifiedBales: 2, verifiedWeightKg: 100 } } }),
      "The saved manifest does not match the closure totals.",
    ],
  ])("refuses %s", (_case, report, message) => {
    expect(() => buildDispatchCloseManifestSpec(report, target)).toThrow(message);
  });
});
