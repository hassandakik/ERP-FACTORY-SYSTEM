import type { AttendanceReportData } from "./types";

/**
 * Scope the report for display only. Keep inactive payroll and attendance on
 * the server, and restore the original report when the user shows them.
 */
export function scopeAttendanceReport(
  data: AttendanceReportData | undefined,
  showInactive: boolean
): AttendanceReportData | undefined {
  if (!data || showInactive || !data.workers.some((worker) => worker.active === false)) return data;

  const workers = data.workers.filter((worker) => worker.active !== false);
  const dailySummary: AttendanceReportData["dailySummary"] = {};
  let presentDays = 0;
  let absentDays = 0;
  for (const { date } of data.dates) {
    const day = { present: 0, absent: 0 };
    for (const worker of workers) {
      const status = worker.attendance[date];
      if (status === "Present") day.present++;
      else if (status === "Absent") day.absent++;
    }
    dailySummary[date] = day;
    presentDays += day.present;
    absentDays += day.absent;
  }
  return {
    ...data,
    workers,
    dailySummary,
    totals: {
      ...data.totals,
      workers: workers.length,
      activeWorkers: workers.length,
      inactiveWorkers: 0,
      presentDays,
      absentDays,
      totalPossibleDays: workers.length * data.dates.length,
    },
  };
}
