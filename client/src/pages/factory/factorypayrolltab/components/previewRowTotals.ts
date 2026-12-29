import type { PreviewWorkerRow } from "../types";

type Overrides = {
  transportOverrides: Readonly<Record<number, string>>;
  advanceOverrides: Readonly<Record<number, string>>;
};

/** Rounds half a cent up like the payroll run; the margin absorbs the error of a binary fraction such as 30.005. */
const cents = (amount: number) => Math.round(amount * 100 + 1e-6) / 100;

/** The transport the payroll run will store: the server's own figure until the user changes the monthly amount. */
function periodTransport(row: PreviewWorkerRow, monthly: number): number {
  if (monthly === row.transportMonthly) return row.transport;
  const shares = row.transportShares;
  if (shares) return cents(cents(monthly * shares.byEnd) - cents(monthly * shares.before));
  return row.totalWorkingDays > 0 ? cents((row.presentDays / row.totalWorkingDays) * monthly) : 0;
}

/**
 * One worker's preview amounts with the user's overrides applied. The header total, the row and the Excel
 * export all read these, so they cannot disagree.
 */
export function previewRowTotals(row: PreviewWorkerRow, { transportOverrides, advanceOverrides }: Overrides) {
  const hasAttendance =
    !!row.machineAttendanceFingerprint ||
    row.presentDates.length > 0 ||
    row.absentDates.length > 0 ||
    row.halfDayDates.length > 0;
  const transportMonthly = parseFloat(transportOverrides[row.id] ?? row.transportMonthly.toFixed(2)) || 0;
  const transportPaid = periodTransport(row, transportMonthly);
  const overtimePay = row.overtimePay ?? 0;
  const advanceDeduction = parseFloat(advanceOverrides[row.id] || "0");
  const salaryDeduction = row.pendingDeductions || 0;
  const net = row.base + row.bonus + overtimePay + transportPaid - advanceDeduction - salaryDeduction;
  return { hasAttendance, transportMonthly, transportPaid, overtimePay, advanceDeduction, salaryDeduction, net };
}

/** The rows of the preview's Excel export, in the shape the server's workbook builder accepts. */
export function previewExportRows(rows: readonly PreviewWorkerRow[], overrides: Overrides) {
  return rows.map((row) => {
    const { hasAttendance: _hasAttendance, ...totals } = previewRowTotals(row, overrides);
    return {
      employeeCode: row.employeeCode || null,
      name: row.name,
      position: row.position || null,
      presentDays: row.presentDays,
      totalWorkingDays: row.totalWorkingDays,
      absentDays: row.absentDays,
      base: row.base,
      bonus: row.bonus,
      ...totals,
    };
  });
}

/** The preview is a snapshot, not a query: a removed salary deduction has to leave its row and net amount here. */
export function withoutDeduction(
  rows: readonly PreviewWorkerRow[],
  workerId: number,
  deduction: PreviewWorkerRow["pendingDeductionRecords"][number]
) {
  return rows.map((row) =>
    row.id !== workerId
      ? row
      : {
          ...row,
          pendingDeductionRecords: row.pendingDeductionRecords.filter((record) => record.id !== deduction.id),
          pendingDeductions: row.pendingDeductions - parseFloat(deduction.amount),
        }
  );
}
