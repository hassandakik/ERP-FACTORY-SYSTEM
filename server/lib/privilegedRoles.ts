/** Roles that may run company-wide admin actions. Use these instead of spelling the list out. */
export const PRIVILEGED_ROLE_LIST = ["Admin", "Owner", "Developer"] as const;
export const PRIVILEGED_ROLES: ReadonlySet<string> = new Set(PRIVILEGED_ROLE_LIST);

export function isPrivilegedRole(role: unknown): boolean {
  return typeof role === "string" && PRIVILEGED_ROLES.has(role);
}
