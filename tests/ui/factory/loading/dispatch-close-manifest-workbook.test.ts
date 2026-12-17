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

type Scan = Report["scans"][number];

// Price, cost and private fields the workbook must never forward.
const PRIVATE_SCAN_FIELDS = { cost: 83, sellingPrice: 99, destination: "Private address" };
const PRIVATE_AUDIT_ENTRY = {
  id: "1",
  dispatchId: "7",
  eventType: "CLOSED",
  actorUsername: "auditor",
  createdAt: "2026-12-01T10:00:00Z",
  details: { note: "Private audit details", price: 222 },
};

function scanFixture(overrides: Partial<Scan> = {}): Scan {
  return {
    ...PRIVATE_SCAN_FIELDS,
    dispatchId: "7",
    baleId: 101,
    baleReference: "000123",
    articleCode: "SH-1",
    productName: "Mixed shirts",
    weightKg: 50.5,
    ...overrides,
  };
}

const LOADING: Report["loading"] = {
  orderId: 42,
  companyName: "Factory",
  customerName: "Private customer",
  proformaName: null,
  containerNumber: null,
  status: "LOADING",
};
const TRIP: NonNullable<Report["trip"]> = {
  id: "7",
  dispatchNumber: 1,
  status: "CLOSED",
  truckPlate: null,
  driverName: null,
  destination: "Private address",
  notes: null,
  containerNumberSnapshot: null,
  createdByUsername: null,
  createdAt: null,
  closedAt: null,
  closedByUsername: null,
};
const CLOSURE: NonNullable<Report["closure"]> = {
  id: "91",
  revision: 2,
  closedByUsername: "closer",
  closedAt: "2026-12-01T10:00:00Z",
  discrepancyReason: null,
  approvedWithDiscrepancies: false,
  reopenedAt: null,
  reopenReason: null,
};
const SUMMARY: Report["comparison"]["summary"] = {
  loadedBales: 2,
  loadedWeightKg: 100.125,
  expectedBales: null,
  verifiedBales: 2,
  expectedWeightKg: null,
  verifiedWeightKg: 100.125,
  matchedBales: 2,
  missingBales: null,
  unexpectedBales: 0,
  crossTripMisplacedBales: 0,
  duplicateBales: 0,
  progressPercent: null,
  weightDifferenceKg: null,
};

function comparison(summary: Partial<Report["comparison"]["summary"]>): Report["comparison"] {
  return {
    articles: [],
    missingBales: [],
    unexpectedBales: [],
    crossTripBales: [],
    duplicateBales: [],
    trips: [],
    summary: { ...SUMMARY, ...summary },
  };
}

function manifest(overrides: Partial<Report> = {}, scans: Scan[] | null = null): Report {
  const rows = scans ?? [
    scanFixture(),
    scanFixture({ baleId: 102, baleReference: "=000124", productName: " =1+1", weightKg: 49.625 }),
  ];
  return {
    source: "CLOSURE",
    generatedAt: "2026-12-01T10:00:00Z",
    loading: LOADING,
    trip: TRIP,
    closure: CLOSURE,
    manifestAvailable: true,
    comparison: comparison({}),
    scans: rows,
    notices: [],
    audit: [PRIVATE_AUDIT_ENTRY],
    auditTruncated: false,
    ...overrides,
  };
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
    const report = manifest({ comparison: comparison({ verifiedBales: 2, verifiedWeightKg: 101 }) }, scans);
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
    ["another order", manifest({ loading: { ...LOADING, orderId: 43 } }), unavailable],
    ["another dispatch", manifest({ trip: { ...TRIP, id: "8" } }), unavailable],
    ["a reopened dispatch", manifest({ trip: { ...TRIP, status: "OPEN" } }), unavailable],
    ["another closure", manifest({ closure: { ...CLOSURE, id: "92" } }), unavailable],
    ["a wrong revision", manifest({ closure: { ...CLOSURE, revision: 1 } }), unavailable],
    ["a manifest marked unavailable", manifest({ manifestAvailable: false }), unavailable],
    ["an empty manifest", manifest({}, []), unavailable],
    ["a scan from another dispatch", manifest({}, [scanFixture({ dispatchId: "8" })]), incomplete],
    ["a missing barcode", manifest({}, [scanFixture({ baleReference: "  " })]), incomplete],
    ["a blank item name", manifest({}, [scanFixture({ productName: "   " })]), incomplete],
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
      manifest({ comparison: comparison({ verifiedBales: 2, verifiedWeightKg: 100 }) }),
      "The saved manifest does not match the closure totals.",
    ],
  ])("refuses %s", (_case, report, message) => {
    expect(() => buildDispatchCloseManifestSpec(report, target)).toThrow(message);
  });
});
