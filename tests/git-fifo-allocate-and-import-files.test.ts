/**
 * GIT agent duty FIFO allocation, the import undo store and import file
 * checks (server/routes/git/_helpersFifoAllocate.ts).
 */
import { afterAll, describe, expect, it } from "vitest";
import {
  MAX_IMPORT_UNDO_ENTRIES,
  UNDO_TTL_MS,
  checkImportSpreadsheetFile,
  fifoAllocate,
  importUndoCleanupTimer,
  importUndoStore,
  pruneImportUndoStore,
  type ContainerRow,
} from "../server/routes/git/_helpersFifoAllocate";

afterAll(() => clearInterval(importUndoCleanupTimer));

const row = (id: number, overrides: Partial<ContainerRow> = {}): ContainerRow => ({
  id,
  containerNumber: `C${id}`,
  companyId: 1,
  numberPlate: null,
  offloadDate: "2026-01-10",
  borderDate: "2026-01-05",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  transporter: null,
  location: null,
  dutyFee: 100,
  status: "Offloaded",
  supplierName: null,
  supplierCode: null,
  ...overrides,
});

describe("fifoAllocate", () => {
  it("clears the oldest containers first by offload, border and creation date, then id", () => {
    const rows = [
      row(6),
      row(5),
      row(4, { createdAt: new Date("2025-12-31T00:00:00Z") }),
      row(3, { borderDate: "2026-01-01" }),
      row(2, { borderDate: null }),
      row(1, { offloadDate: "2026-01-02" }),
      row(7, { offloadDate: null }),
    ];
    const { clearedRows, partialRows, openRows } = fifoAllocate(rows, 250);
    expect(clearedRows.map((r) => r.id)).toEqual([1, 3, 4, 5]);
    expect(partialRows.map((r) => [r.id, r.clearedAmount, r.remainingAmount, r.allocationStatus])).toEqual([
      [6, 50, 50, "Partially Cleared"],
    ]);
    expect(openRows.map((r) => [r.id, r.remainingAmount, r.allocationStatus])).toEqual([
      [2, 100, "Open"],
      [7, 100, "Open"],
    ]);
  });

  it("leaves everything open when more is owed than the containers' duty", () => {
    const { clearedRows, partialRows, openRows } = fifoAllocate([row(1), row(2)], 500);
    expect(clearedRows).toEqual([]);
    expect(partialRows).toEqual([]);
    expect(openRows.map((r) => r.clearedAmount)).toEqual([0, 0]);
  });
});

describe("import undo store", () => {
  it("drops expired entries and keeps only the newest entries within the cap", () => {
    importUndoStore.clear();
    const now = 10 * UNDO_TTL_MS;
    importUndoStore.set("expired", { companyId: 1, createdAt: now - UNDO_TTL_MS, changes: [] });
    for (let index = 0; index < MAX_IMPORT_UNDO_ENTRIES + 2; index += 1) {
      importUndoStore.set(`import-${index}`, { companyId: 1, createdAt: now - index, changes: [] });
    }
    pruneImportUndoStore(now);
    expect(importUndoStore.has("expired")).toBe(false);
    expect(importUndoStore.size).toBe(MAX_IMPORT_UNDO_ENTRIES);
    expect(importUndoStore.has("import-0")).toBe(false);
    expect(importUndoStore.has("import-1")).toBe(false);
    expect(importUndoStore.has(`import-${MAX_IMPORT_UNDO_ENTRIES + 1}`)).toBe(true);
    importUndoStore.clear();
    pruneImportUndoStore();
    expect(importUndoStore.size).toBe(0);
  });
});

describe("checkImportSpreadsheetFile", () => {
  const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  it("accepts .xlsx workbooks and .csv files with any CSV-like type", () => {
    expect(checkImportSpreadsheetFile({ originalname: "Tracking.XLSX", mimetype: xlsx })).toBeNull();
    for (const mimetype of ["text/csv", "application/vnd.ms-excel", "application/octet-stream"]) {
      expect(checkImportSpreadsheetFile({ originalname: "tracking.csv", mimetype })).toBeNull();
    }
  });

  it("refuses legacy .xls, mislabelled workbooks and other files", () => {
    expect(
      checkImportSpreadsheetFile({ originalname: "old.xls", mimetype: "application/vnd.ms-excel" })?.message
    ).toMatch(/xls/i);
    for (const file of [
      { originalname: "tracking.xlsx", mimetype: "text/csv" },
      { originalname: "tracking.csv", mimetype: "image/png" },
      { originalname: "tracking.pdf", mimetype: "application/pdf" },
    ]) {
      const refused = checkImportSpreadsheetFile(file);
      expect(refused?.statusCode).toBe(400);
      expect(refused?.message).toBe("Only Excel workbooks (.xlsx) or CSV files (.csv) are allowed");
    }
  });
});
