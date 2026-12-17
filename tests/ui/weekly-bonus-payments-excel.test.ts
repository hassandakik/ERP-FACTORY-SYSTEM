/**
 * The weekly bonus payments Excel export, built for real: one detail row per
 * reviewed worker/week and a Worker Totals sheet that keeps approved-unpaid,
 * paid and reversed amounts apart.
 */
import { defined } from "@shared/defined";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import {
  buildWeeklyBonusPaymentsWorkbook,
  type WeeklyBonusPaymentExportRow,
} from "@/pages/factory/productiontargets/weeklyBonusPaymentsExcel";

const row = (week: string, extra: Partial<WeeklyBonusPaymentExportRow>): WeeklyBonusPaymentExportRow => ({
  reviewId: week,
  weekStart: week,
  weekEnd: week,
  workerId: 7,
  workerName: "Ali",
  targetBales: "50",
  creditedBales: 52,
  extraBales: "2",
  approvedAmount: "25.00",
  methodVersionId: 1,
  decisionStatus: "approved",
  reviewedBy: "admin",
  reviewedAt: `${week}T12:00:00Z`,
  snapshot: null,
  paymentId: null,
  paymentStatus: null,
  paymentDate: null,
  cashAccountName: null,
  voucherId: null,
  reversalVoucherId: null,
  ...extra,
});

describe("weekly bonus payments workbook", () => {
  it("lists each reviewed week and totals paid, unpaid and reversed amounts per worker", () => {
    const book = buildWeeklyBonusPaymentsWorkbook(
      [
        row("2026-01-05", { paymentId: 1, paymentStatus: "POSTED", paymentDate: "2026-01-12", voucherId: 9 }),
        row("2026-01-12", {}),
        row("2026-01-19", { paymentId: 2, paymentStatus: "REVERSED", paymentDate: "2026-01-26", voucherId: 10 }),
      ],
      "2026-01-05",
      "2026-01-25",
      ExcelJS.Workbook
    );
    const totals = book.getWorksheet("Worker Totals");
    expect(totals).toBeDefined();
    const values: string[][] = [];
    defined(totals, "totals").eachRow((sheetRow) =>
      values.push((sheetRow.values as unknown[]).slice(1).map((value) => String(value ?? "")))
    );
    const header = defined(
      values.find((line) => line[0] === "Worker"),
      "....find((line) => line[0] === 'Worker')"
    );
    const ali = defined(
      values.find((line) => line[0] === "Ali"),
      "values.find((line) => line[0] === 'Ali')"
    );
    const cell = (name: string) => Number(ali[header.indexOf(name)]);
    expect(cell("Reviewed Weeks")).toBe(3);
    expect(cell("Approved & Unpaid USD")).toBe(25);
    expect(cell("Paid USD")).toBe(25);
    expect(cell("Reversed Gross USD")).toBe(25);
  });
});
