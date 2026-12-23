import { describe, expect, it } from "vitest";
import type { PressingReportColumn } from "@shared/pressingReportContracts";
import type { PressingDetailRow } from "./PressingDetailRow";
import { pressingCell, pressingDisplayDateTime } from "./pressingReportCells";
import type { PressingCondensedRow } from "./pressingReportClient";

const shared = {
  productionDate: "2026-11-18",
  machineId: 1,
  machineName: "Press 1",
  operatorUserId: "u1",
  operatorName: " Ali ",
  shiftId: 2,
  articleCode: "A1",
  productName: "Shirts",
  weightKg: "45.50",
  timezoneName: "UTC",
};
const scan: PressingDetailRow = {
  ...shared,
  id: 5,
  referenceNumber: "HMDA100001",
  confirmedAt: "2026-11-18T09:15:30Z",
  deviceCapturedAt: null,
  voidedAt: null,
  secondsSincePrevious: "75",
};
const group: PressingCondensedRow = {
  ...shared,
  voided: true,
  bales: 12,
  firstScanAt: "2026-11-18T06:00:00Z",
  lastScanAt: "2026-11-18T14:00:00Z",
};
const COLUMNS: PressingReportColumn[] = [
  "referenceNumber",
  "articleCode",
  "productName",
  "weightKg",
  "machineName",
  "operatorName",
  "shiftId",
  "productionDate",
  "confirmedAt",
  "deviceCapturedAt",
  "secondsSincePrevious",
  "status",
  "bales",
  "firstScanAt",
  "lastScanAt",
];
const cells = (row: PressingDetailRow | PressingCondensedRow) => COLUMNS.map((column) => pressingCell(row, column));

describe("pressing report cells", () => {
  it("shows a single scan, with its time in Beirut", () => {
    const shown = cells(scan);
    expect(shown.slice(0, 8)).toEqual(["HMDA100001", "A1", "Shirts", 45.5, "Press 1", "Ali", 2, "18/11/2026"]);
    expect(shown[8]).toContain("11:15:30");
    expect(shown.slice(9)).toEqual(["—", 75, "Confirmed", 1, "", ""]);
  });

  it("shows a group of scans with its first and last time", () => {
    const shown = cells(group);
    expect(shown[0]).toBe("—");
    expect(shown.slice(8, 13)).toEqual(["—", "—", "", "Voided", 12]);
    expect(shown[13]).toContain("08:00:00");
    expect(shown[14]).toMatch(/0?4:00:00|16:00:00/);
  });

  it("marks missing and voided values", () => {
    const shown = cells({
      ...scan,
      articleCode: null,
      productName: null,
      operatorName: " ",
      shiftId: null,
      voidedAt: "2026-11-18T10:00:00Z",
      secondsSincePrevious: null,
    });
    expect(shown.slice(1, 3)).toEqual(["", ""]);
    expect(shown.slice(5, 7)).toEqual(["Display name not set", "—"]);
    expect(shown.slice(10, 12)).toEqual(["", "Voided"]);
    expect(pressingDisplayDateTime("not a date")).toBe("—");
  });
});
