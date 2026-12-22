/**
 * Mirror the server's Beirut-calendar rule for UI feedback only.
 * Server independently enforces the company-role and date approval policy.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { factoryLocalDate, factoryPastCalendarDates } from "@shared/factoryLocalDate";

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

/** Only authenticated Owners may bypass historical approval for Sunday dates. */
export function canSkipAttendanceApproval(role: string | undefined, dates: string[]): boolean {
  if (hasRolePermission(role, "system.admin")) return true;
  return (
    hasRolePermission(role, "company.owner") &&
    dates.every((date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00.000Z`).getUTCDay() === 0)
  );
}

/** Avoid resubmitting unchanged weekdays when an Owner corrects past Sundays in a wider range. */
export function attendanceSaveDates(
  role: string | undefined,
  dates: string[],
  initial: Record<string, boolean>,
  checked: Record<string, boolean>,
  today = attendanceToday()
): string[] {
  if (!hasRolePermission(role, "company.owner")) return dates;
  const changed = dates.filter((date) => initial[date] !== checked[date]);
  const past = factoryPastCalendarDates(changed, today);
  return past.length && canSkipAttendanceApproval(role, past) ? changed : dates;
}
