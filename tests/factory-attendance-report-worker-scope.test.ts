import { describe, expect, it } from "vitest";
import { scopeAttendanceReport } from "../client/src/pages/factory/factoryworkerattendancereport/workerScope";
import type {
  AttendanceReportData,
  WorkerReportRow,
} from "../client/src/pages/factory/factoryworkerattendancereport/types";

const date = "2026-11-01";

function worker(id: number, active: boolean | undefined, status: string): WorkerReportRow {
  return {
    id,
    employeeCode: String(id),
    fullName: `Worker ${id}`,
    active,
    attendance: { [date]: status },
    presentCount: Number(status === "Present"),
    absentCount: Number(status === "Absent"),
    recordedCount: Number(status === "Present" || status === "Absent"),
    attendancePct: status === "Present" ? 100 : status === "Absent" ? 0 : null,
    baseSalary: "100",
    salaryType: "Monthly",
    transportAllowance: "0",
    expectedSalary: "100",
    paidSalary: "10",
    remainingSalary: "90",
    cashPaidSalary: "10",
    advancesSettled: "0",
    salarySource: "payroll",
  };
}

function report(workers: WorkerReportRow[]): AttendanceReportData {
  const present = workers.reduce((sum, row) => sum + row.presentCount, 0);
  const absent = workers.reduce((sum, row) => sum + row.absentCount, 0);
  return {
    startDate: date,
    endDate: date,
    dates: [{ date, label: "1", abbr: "Su", isWeekend: true }],
    workers,
    dailySummary: { [date]: { present, absent } },
    totals: {
      workers: workers.length,
      activeWorkers: workers.filter((row) => row.active !== false).length,
      inactiveWorkers: workers.filter((row) => row.active === false).length,
      presentDays: present,
      absentDays: absent,
      totalPossibleDays: workers.length,
    },
  };
}

describe("attendance report inactive visibility", () => {
  it("hides inactive workers and excludes their attendance and salary rows from the report scope", () => {
    const data = report([worker(1, true, "Present"), worker(2, false, "Absent"), worker(3, undefined, "Leave")]);
    const scoped = scopeAttendanceReport(data, false);
    expect(scoped?.workers.map((row) => row.id)).toEqual([1, 3]);
    expect(scoped?.dailySummary[date]).toEqual({ present: 1, absent: 0 });
    expect(scoped?.totals).toEqual({
      workers: 2,
      activeWorkers: 2,
      inactiveWorkers: 0,
      presentDays: 1,
      absentDays: 0,
      totalPossibleDays: 2,
    });
    expect(scoped?.workers.reduce((sum, row) => sum + Number(row.expectedSalary), 0)).toBe(200);
    expect(data.workers).toHaveLength(3);
    expect(data.dailySummary[date]).toEqual({ present: 1, absent: 1 });
  });

  it("restores the unchanged report and historic salary rows when inactive workers are shown", () => {
    const data = report([worker(1, true, "Present"), worker(2, false, "Absent")]);
    expect(scopeAttendanceReport(data, true)).toBe(data);
    expect(scopeAttendanceReport(data, false)?.workers).toHaveLength(1);
    expect(scopeAttendanceReport(data, true)?.workers[1].paidSalary).toBe("10");
  });

  it("handles an empty active roster and preserves the empty-day summary", () => {
    const data = report([worker(1, false, "Absent")]);
    const scoped = scopeAttendanceReport(data, false);
    expect(scoped?.workers).toEqual([]);
    expect(scoped?.dailySummary[date]).toEqual({ present: 0, absent: 0 });
    expect(scoped?.totals.totalPossibleDays).toBe(0);
    expect(scopeAttendanceReport(undefined, false)).toBeUndefined();
  });

  it("keeps existing all-active reports unchanged", () => {
    const data = report([worker(1, true, "Present")]);
    expect(scopeAttendanceReport(data, false)).toBe(data);
  });
});
