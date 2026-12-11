/**
 * Individual access: per-user Allow / Deny overrides on the role permission
 * catalog (modules, pages, tabs, actions, sensitive fields, exports).
 *
 * An administrator can switch a page, tab or action on or off for one person
 * in one company, whatever that person's role allows. The override replaces
 * the role's stored value for that key, so:
 *
 *   override Allow → allowed for every role tier (also Normal User, whose
 *                    role is deny-by-default);
 *   override Deny  → refused for every role tier;
 *   no override    → the role's permission applies exactly as before.
 *
 * Hard limits still win over any override:
 *   - Admin and Developer always have full access; overrides do not apply.
 *   - POS users keep their curated POS access unchanged; overrides do not apply.
 *   - Settings, user/company management and remote support can never be
 *     granted individually (they can still be denied).
 *   - View Only and Create Only can never be granted actions; their global
 *     write guards and the Create Only always-denied keys stay in force.
 *   - ERP Tester never gets Settings (enforced in permissionHelpers).
 *
 * Server enforcement merges overrides into the caller's permission map before
 * every role-permission check; the client receives the merged rows from
 * GET /api/my-permissions, so menus, tabs and buttons follow automatically.
 */
import { PERMISSION_BY_KEY, PERMISSION_CATALOG, type PermissionEntry } from "./permissionConfig";

/** Roles whose access can be changed per person. */
export const USER_OVERRIDE_ELIGIBLE_ROLES: ReadonlySet<string> = new Set([
  "Owner",
  "Manager",
  "Normal User",
  "ERP Tester",
  "View Only",
  "Create Only",
]);

/** Keys that may be denied but never granted to an individual. */
export const USER_OVERRIDE_NEVER_GRANTED_KEYS: ReadonlySet<string> = new Set([
  "mod_settings",
  "page_settings",
  "settings",
  "act_manage_users",
  "act_manage_companies",
  "remote_support_view",
  "remote_support_mouse",
  "remote_support_keyboard",
  "remote_support_audit",
]);

const READ_ONLY_ROLES: ReadonlySet<string> = new Set(["View Only", "Create Only"]);

export const USER_OVERRIDE_MAX_ENTRIES = 500;
export const USER_OVERRIDE_REASON_MAX_LENGTH = 500;

export type UserOverrideIneligibleReason = "system_role" | "pos_role" | "unknown_role";

export function userOverrideIneligibleReason(role: string | null | undefined): UserOverrideIneligibleReason | null {
  if (role === "Admin" || role === "Developer") return "system_role";
  if (role === "POS") return "pos_role";
  if (!role || !USER_OVERRIDE_ELIGIBLE_ROLES.has(role)) return "unknown_role";
  return null;
}

export function isUserOverrideEligibleRole(role: string | null | undefined): boolean {
  return userOverrideIneligibleReason(role) === null;
}

/** Catalog entries that can carry an individual override for this role. */
export function userOverrideCatalog(role: string | null | undefined): PermissionEntry[] {
  if (!isUserOverrideEligibleRole(role)) return [];
  return PERMISSION_CATALOG.filter((entry) => entry.type !== "pos");
}

export type UserOverrideRefusal = "unknown_key" | "never_granted" | "read_only_role_action" | "tester_settings";

/** Why this override may not be saved, or null when it may. */
export function userOverrideRefusal(role: string, featureKey: string, enabled: boolean): UserOverrideRefusal | null {
  const entry = PERMISSION_BY_KEY[featureKey];
  if (!entry || entry.type === "pos") return "unknown_key";
  if (!enabled) return null;
  if (USER_OVERRIDE_NEVER_GRANTED_KEYS.has(featureKey)) return "never_granted";
  if (role === "ERP Tester" && featureKey.includes("settings")) return "tester_settings";
  if (READ_ONLY_ROLES.has(role) && entry.type === "action") return "read_only_role_action";
  return null;
}

export function userOverrideRefusalMessage(reason: UserOverrideRefusal): string {
  switch (reason) {
    case "unknown_key":
      return "This permission is not recognised.";
    case "never_granted":
      return "Settings, user management, company management and remote support cannot be granted individually.";
    case "read_only_role_action":
      return "View Only and Create Only users cannot be granted actions.";
    case "tester_settings":
      return "ERP Tester can never be granted Settings.";
  }
}

export interface UserFeatureOverride {
  featureKey: string;
  enabled: boolean;
}

/**
 * Replace the role's stored values with the person's overrides. Returns a new
 * map; the input is not changed. Ineligible roles get the role map unchanged,
 * and stored overrides that are no longer permitted (for example after a role
 * change) are ignored rather than applied.
 */
export function applyUserFeatureOverrides(
  roleMap: ReadonlyMap<string, boolean>,
  role: string,
  overrides: readonly UserFeatureOverride[]
): Map<string, boolean> {
  const merged = new Map(roleMap);
  for (const override of applicableUserOverrides(role, overrides)) merged.set(override.featureKey, override.enabled);
  return merged;
}

export interface PermissionRowLike {
  featureKey: string;
  enabled: boolean;
}

export type MergedPermissionRow<T extends PermissionRowLike> = (T | PermissionRowLike) & {
  source: "role" | "user_override";
};

/** Overrides that apply to this role, in order; later entries for a key win. */
export function applicableUserOverrides(
  role: string,
  overrides: readonly UserFeatureOverride[]
): UserFeatureOverride[] {
  if (!isUserOverrideEligibleRole(role)) return [];
  return overrides.filter((override) => userOverrideRefusal(role, override.featureKey, override.enabled) === null);
}

/** Rows for GET /api/my-permissions: role rows with the person's overrides applied. */
export function mergeUserOverridesIntoRows<T extends PermissionRowLike>(
  roleRows: readonly T[],
  role: string,
  overrides: readonly UserFeatureOverride[]
): MergedPermissionRow<T>[] {
  const applied = new Map(applicableUserOverrides(role, overrides).map((o) => [o.featureKey, o.enabled]));
  const rows: MergedPermissionRow<T>[] = roleRows.map((row) =>
    applied.has(row.featureKey)
      ? { ...row, enabled: applied.get(row.featureKey) as boolean, source: "user_override" as const }
      : { ...row, source: "role" as const }
  );
  const roleKeys = new Set(roleRows.map((row) => row.featureKey));
  for (const [featureKey, enabled] of applied) {
    if (!roleKeys.has(featureKey)) rows.push({ featureKey, enabled, source: "user_override" });
  }
  return rows;
}

/**
 * ERP sidebar page keys follow the same switches: an override on `page_<key>`
 * adds or removes the ERP page `<key>` from the person's saved page list.
 */
export function applyUserOverridesToErpPageKeys(
  role: string,
  pageKeys: readonly string[],
  overrides: readonly UserFeatureOverride[],
  knownPageKeys: readonly string[]
): string[] {
  const result = new Set(pageKeys);
  const known = new Set(knownPageKeys);
  for (const override of applicableUserOverrides(role, overrides)) {
    if (!override.featureKey.startsWith("page_")) continue;
    const pageKey = override.featureKey.slice("page_".length);
    if (!known.has(pageKey)) continue;
    if (override.enabled) result.add(pageKey);
    else result.delete(pageKey);
  }
  return [...result];
}

/** One `{ featureKey, enabled }` entry for a recognized, non-POS permission, or null. */
function parseOverrideEntry(entry: unknown): UserFeatureOverride | null {
  if (!entry || typeof entry !== "object") return null;
  const { featureKey, enabled } = entry as Record<string, unknown>;
  if (typeof featureKey !== "string" || typeof enabled !== "boolean") return null;
  const known = PERMISSION_BY_KEY[featureKey];
  return known && known.type !== "pos" ? { featureKey, enabled } : null;
}

/** Validate a PUT body: unique known keys, booleans, within limits. */
export function parseUserFeatureOverrides(value: unknown): UserFeatureOverride[] | null {
  if (!Array.isArray(value) || value.length > USER_OVERRIDE_MAX_ENTRIES) return null;
  const seen = new Set<string>();
  const result: UserFeatureOverride[] = [];
  for (const entry of value) {
    const parsed = parseOverrideEntry(entry);
    if (!parsed || seen.has(parsed.featureKey)) return null;
    seen.add(parsed.featureKey);
    result.push(parsed);
  }
  return result;
}
