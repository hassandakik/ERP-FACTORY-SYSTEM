/**
 * Short-lived in-process cache for the rows behind every permission check:
 * a company's role feature permissions and one person's individual access
 * overrides. Without it each authenticated request re-reads both.
 *
 * Writers call invalidatePermissionCache (storage upserts, the override store
 * and the admin routes, again after their transaction commits), so a change
 * made through this instance applies on the next request. Another instance,
 * or a write that bypasses those paths, is seen within the TTL.
 *
 * Company membership and role (user_company_roles) are NOT cached: removing a
 * person from a company still takes effect immediately.
 *
 * PERMISSION_CACHE_TTL_MS sets the TTL (0 disables; default 20 s, or 0 under
 * NODE_ENV=test because many tests write these tables directly).
 */
import type { RoleFeaturePermission } from "@shared/schema";
import type { UserFeatureOverride } from "@shared/userAccessOverrides";

const DEFAULT_TTL_MS = 20_000;
const MAX_TTL_MS = 60_000;
const MAX_ENTRIES = 5_000;

interface Entry<T> {
  expiresAt: number;
  value: Promise<T>;
}

export interface PermissionMapCache {
  roleFeaturePermissions(
    companyId: number,
    load: () => Promise<RoleFeaturePermission[]>
  ): Promise<RoleFeaturePermission[]>;
  userFeatureOverrides(
    companyId: number,
    userId: string,
    load: () => Promise<UserFeatureOverride[]>,
    role?: string
  ): Promise<UserFeatureOverride[]>;
  invalidate(scope?: { companyId?: number; userId?: string }): void;
}

export function readPermissionCacheTtl(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.PERMISSION_CACHE_TTL_MS;
  if (raw == null || raw.trim() === "") return env.NODE_ENV === "test" ? 0 : DEFAULT_TTL_MS;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= MAX_TTL_MS ? parsed : DEFAULT_TTL_MS;
}

export function createPermissionMapCache(options: {
  ttlMs: number | (() => number);
  now?: () => number;
}): PermissionMapCache {
  const now = options.now ?? Date.now;
  const ttl = typeof options.ttlMs === "function" ? options.ttlMs : () => options.ttlMs as number;
  const roles = new Map<number, Entry<RoleFeaturePermission[]>>();
  const overrides = new Map<string, Entry<UserFeatureOverride[]>>();
  // Bumped on every invalidation so a load that started before it is never stored.
  let generation = 0;

  function read<K, T>(map: Map<K, Entry<T>>, key: K, load: () => Promise<T>): Promise<T> {
    const ttlMs = ttl();
    if (ttlMs <= 0) return load();
    const hit = map.get(key);
    if (hit && hit.expiresAt > now()) return hit.value;
    if (map.size >= MAX_ENTRIES) map.clear();
    const startedAt = generation;
    const value = load();
    const entry = { expiresAt: now() + ttlMs, value };
    map.set(key, entry);
    value.then(
      () => {
        if (startedAt !== generation && map.get(key) === entry) map.delete(key);
      },
      () => {
        if (map.get(key) === entry) map.delete(key);
      }
    );
    return value;
  }

  return {
    roleFeaturePermissions: (companyId, load) => read(roles, companyId, load),
    userFeatureOverrides: (companyId, userId, load, role = "") =>
      read(overrides, `${companyId}:${JSON.stringify(userId)}:${role}`, load),
    invalidate(scope = {}) {
      generation += 1;
      if (scope.companyId === undefined) {
        roles.clear();
        overrides.clear();
        return;
      }
      roles.delete(scope.companyId);
      const prefix = `${scope.companyId}:`;
      for (const key of overrides.keys()) {
        if (
          key.startsWith(prefix) &&
          (scope.userId === undefined || key.startsWith(`${prefix}${JSON.stringify(scope.userId)}:`))
        ) {
          overrides.delete(key);
        }
      }
    },
  };
}

// The TTL is read on each lookup so it follows the environment of the running process.
export const permissionMapCache = createPermissionMapCache({ ttlMs: () => readPermissionCacheTtl() });

/** Drop cached permission rows for a company (and one person), or everything. */
export function invalidatePermissionCache(scope?: { companyId?: number; userId?: string }): void {
  permissionMapCache.invalidate(scope);
}
