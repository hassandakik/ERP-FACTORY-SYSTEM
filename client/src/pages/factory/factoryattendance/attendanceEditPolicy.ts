/**
 * Mirror the server's Beirut-calendar rule for UI feedback only.
 * Server independently enforces the company-role and date approval policy.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { factoryLocalDate, factoryPastCalendarDates, isCurrentFactoryMonthToDate } from "@shared/factoryLocalDate";

export function attendanceToday(): string {
  return factoryLocalDate();
}

export function attendancePastDates(dates: string[]): string[] {
  return factoryPastCalendarDates(dates);
}

export interface AttendanceAdminCredentials {
  adminUsername: string;
  adminPassword: string;
}

export function canSkipAttendanceApproval(
  role: string | undefined,
  dates: string[],
  today = attendanceToday()
): boolean {
  if (hasRolePermission(role, "system.admin")) return true;
  return hasRolePermission(role, "company.owner") && dates.every((date) => isCurrentFactoryMonthToDate(date, today));
}

/** Do not resubmit unchanged dates from a previous month with an Owner's corrections. */
export function attendanceSaveDates(
  role: string | undefined,
  dates: string[],
  initial: Record<string, boolean>,
  checked: Record<string, boolean>,
  today = attendanceToday()
): string[] {
  if (!hasRolePermission(role, "company.owner")) return dates;
  const changed = dates.filter((date) => initial[date] !== checked[date]);
  return changed.length && canSkipAttendanceApproval(role, changed, today) ? changed : dates;
}
