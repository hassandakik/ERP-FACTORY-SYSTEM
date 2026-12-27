import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { factoryLocalDate } from "@shared/factoryLocalDate";

/** Server-enforced Beirut calendar date, including DST changes. */
export function factoryAttendanceToday(): string {
  return factoryLocalDate();
}

export function isValidAttendanceDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export type AttendanceAdminCredentials = {
  adminUsername?: unknown;
  adminPassword?: unknown;
};

export type AttendanceApprover = {
  id: string;
  username: string;
  authorizationMethod: "admin_password" | "authenticated_role";
};

export function lacksAdminAccess(admin: {
  id: string;
  username: string;
  password: string;
  active: boolean;
  role: string;
}) {
  return !admin || !admin.active || !hasRolePermission(admin.role, "company.admin");
}
