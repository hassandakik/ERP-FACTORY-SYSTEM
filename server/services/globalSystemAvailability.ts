import { pool } from "../db";
import { logger } from "../lib/logger";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { SYSTEM_OFFLINE_DURATION_MS } from "@shared/systemAvailability";

const settingKey = "global_system_offline_until";
const cacheMs = 1_000;
let cachedUntil = 0;
let cacheExpiresAt = 0;
let generation = 0;
let pending: Promise<number> | null = null;

/** One global setting, shared by every company and server process. Missing means online. */
export async function readGlobalOfflineUntil(): Promise<number> {
  if (Date.now() < cacheExpiresAt) return cachedUntil;
  if (!pending) {
    const readGeneration = generation;
    pending = pool
      .query<{ value: string | null }>("SELECT value FROM system_settings WHERE key = $1", [settingKey])
      .then(({ rows }) => {
        if (readGeneration === generation) {
          cachedUntil = Number(rows[0]?.value) || 0;
          cacheExpiresAt = Date.now() + cacheMs;
        }
        return cachedUntil;
      })
      .catch((error) => {
        // A failed read must not prolong a timed lock or create a new outage.
        logger.warn("[SystemAvailability] Could not read global offline status", { error });
        cacheExpiresAt = Date.now() + cacheMs;
        return cachedUntil;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

/** Realtime traffic also honors the most recently read global state. */
export function isCachedSystemOfflineForRole(role: unknown): boolean {
  return cachedUntil > Date.now() && !hasRolePermission(role, "system.developer");
}

export async function setGlobalSystemOffline(offline: boolean): Promise<number> {
  const until = offline ? Date.now() + SYSTEM_OFFLINE_DURATION_MS : 0;
  await pool.query(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [settingKey, String(until)]
  );
  generation++;
  cachedUntil = until;
  cacheExpiresAt = Date.now() + cacheMs;
  return until;
}
