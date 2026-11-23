// Extracted from ./browserSyncApply.ts
import type { PoolClient } from "pg";
import { pool } from "../../db";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import type { BrowserActor } from "./browserOperationKinds";
import { BrowserSyncRefusal } from "./browserSyncApplyTypes";

const REVIEWER_ROLES = new Set(["Admin", "Developer"]);

export async function inTenantTransaction<T>(companyId: number, run: (client: PoolClient) => Promise<T>): Promise<T> {
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await run(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });
}

/** Serialise one device, and keep its id away from other users, companies and factory sites. */
export async function lockDevice(client: PoolClient, actor: BrowserActor, deviceId: string): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('offline-browser-device:' || $1))", [deviceId]);
  const other = await client.query(
    `SELECT 1 FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND (company_id <> $2 OR actor_user_id <> $3) LIMIT 1`,
    [deviceId, actor.companyId, actor.userId]
  );
  const site = await client
    .query(
      `SELECT 1 WHERE to_regclass('public.factory_edge_event_stage_cursor') IS NOT NULL
        AND EXISTS (SELECT 1 FROM factory_edge_event_stage_cursor WHERE site_id = $1::uuid)`,
      [deviceId]
    )
    .catch(() => ({ rows: [] }));
  if (other.rows.length || site.rows.length) throw new BrowserSyncRefusal("OFFLINE_BROWSER_DEVICE_BOUND", 403);
}

export async function reviewerRole(client: PoolClient, actor: BrowserActor): Promise<boolean> {
  const found = await client.query(
    `SELECT r.role FROM user_company_roles r JOIN users u ON u.id = r.user_id
      WHERE r.user_id = $1 AND r.company_id = $2 AND u.active = true`,
    [actor.userId, actor.companyId]
  );
  return found.rows.some((row) => REVIEWER_ROLES.has(String(row.role)));
}
