/**
 * Groups of company roles that several screens and routes ask about together.
 * For a permission with its own name use `hasRolePermission` in
 * `shared/accessControlV2RolePermissions.ts`; add a group here only when the
 * same roles are listed in more than one place. Names are case-sensitive.
 */
import type { CompanyRoleName } from "./accessControlV2RolePermissions";

const group = (...roles: CompanyRoleName[]): ReadonlySet<string> => new Set<string>(roles);

/** The people who run a company: every privileged role and the Manager. */
export const MANAGEMENT_ROLES = group("Admin", "Owner", "Developer", "Manager");

/** Admin and Owner, without the Developer. */
export const ADMIN_OR_OWNER_ROLES = group("Admin", "Owner");

/** Roles that may look at records but not change them. */
export const READ_ONLY_ROLES = group("View Only", "Create Only", "ERP Tester");

/** Roles that may not write in the back office: the read-only ones and the POS terminal. */
export const NO_BACK_OFFICE_WRITE_ROLES = group("View Only", "Create Only", "ERP Tester", "POS");

/** Whether `role` (an exact role name) is in the group. Anything but a string is not. */
export function isRoleIn(roles: ReadonlySet<string>, role: unknown): boolean {
  return typeof role === "string" && roles.has(role);
}
