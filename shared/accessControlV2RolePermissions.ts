/**
 * Named role permissions for Permissions V2 (audit 3.9).
 *
 * The V2 evaluator (shared/effectivePermissions.ts) decides business
 * resource/action permissions; its step 2 leaves the system-managed role
 * semantics outside the rule tables. Until this module those semantics were
 * spelled out as role-name string comparisons in ~170 server files
 * (`role === "Developer"`, `role !== "POS"` …). They now have one name each,
 * here, and call sites ask `hasRolePermission(role, "<permission>")`.
 *
 * Each permission lists EXACTLY the roles the replaced comparisons accepted;
 * converting a call site never widens or narrows access. Comparisons are
 * case-sensitive like the originals; `hasRolePermissionIgnoringCase` serves
 * the few call sites that compared an already lower-cased role.
 *
 * scripts/audit-inline-role-checks.mjs ratchets the remaining inline
 * comparisons down.
 */
export const COMPANY_ROLE_NAMES = [
  "Admin",
  "Developer",
  "Owner",
  "Manager",
  "Normal User",
  "POS",
  "View Only",
  "Create Only",
  "ERP Tester",
] as const;

export type CompanyRoleName = (typeof COMPANY_ROLE_NAMES)[number];

export const ROLE_PERMISSIONS = {
  /** Developer-only tools, cross-company support and maintenance. */
  "system.developer": ["Developer"],
  /** System administration: Admin and Developer (V2 hard restriction on system users/maintenance). */
  "system.admin": ["Admin", "Developer"],
  /** Company-privileged roles (server/lib/privilegedRoles.ts PRIVILEGED_ROLE_LIST). */
  "company.privileged": ["Admin", "Owner", "Developer"],
  /** Owner-level business authority: Owner and Developer. */
  "company.owner_or_developer": ["Owner", "Developer"],
  /** Roles that edit dated records within the session's daybook edit window. */
  "company.dated_edit_window": ["Owner", "Manager", "ERP Tester"],
  "company.admin": ["Admin"],
  "company.owner": ["Owner"],
  "company.manager": ["Manager"],
  "company.normal_user": ["Normal User"],
  /** The POS terminal role (location-bound, sales only). */
  "pos.terminal": ["POS"],
  /** Read-only and restricted roles. */
  "restricted.view_only": ["View Only"],
  "restricted.create_only": ["Create Only"],
  "restricted.erp_tester": ["ERP Tester"],
} as const satisfies Record<string, readonly CompanyRoleName[]>;

export type RolePermission = keyof typeof ROLE_PERMISSIONS;

/** Whether `role` (an exact role name) holds `permission`. Non-strings hold nothing. */
export function hasRolePermission(role: unknown, permission: RolePermission): boolean {
  return typeof role === "string" && (ROLE_PERMISSIONS[permission] as readonly string[]).includes(role);
}

/** For call sites that compare a lower-cased role ("admin", "owner", "developer"). */
export function hasRolePermissionIgnoringCase(role: unknown, permission: RolePermission): boolean {
  if (typeof role !== "string") return false;
  const lowered = role.toLowerCase();
  return (ROLE_PERMISSIONS[permission] as readonly string[]).some((name) => name.toLowerCase() === lowered);
}
