// Extracted from ./browserSyncApply.ts
import type { PoolClient } from "pg";
import { pool } from "../../db";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import type { BrowserActor } from "./browserOperationKinds";
import { BrowserSyncRefusal } from "./browserSyncApplyTypes";

/** Do not let replay substitute for the current online cashier/location checks. */
export async function checkPosCashReplayAccess(
  client: PoolClient,
  actor: BrowserActor,
  locationId: unknown,
  cashAccountId: unknown
): Promise<void> {
  const allowed = await client.query(
    `SELECT 1 FROM user_company_roles r
       JOIN users u ON u.id = r.user_id AND u.active
       JOIN companies c ON c.id = r.company_id AND c.active AND c.company_type = 'erp'
       JOIN user_locations ul ON ul.user_id = r.user_id AND ul.company_id = r.company_id
       JOIN locations l ON l.id = ul.location_id AND l.company_id = r.company_id AND l.active
       JOIN user_location_cash_accounts m
         ON m.user_id = ul.user_id AND m.company_id = ul.company_id AND m.location_id = ul.location_id
      WHERE r.user_id = $1 AND r.company_id = $2 AND ul.location_id = $3 AND m.cash_account_id = $4
        AND r.role = 'POS' AND NOT COALESCE(r.pos_view_only, false)
        AND NOT EXISTS (SELECT 1 FROM pos_shifts sh WHERE sh.company_id = r.company_id
          AND sh.user_id = r.user_id AND sh.location_id = ul.location_id AND sh.status = 'open')
      FOR SHARE OF r, ul, m, c, l, u`,
    [actor.userId, actor.companyId, locationId, cashAccountId]
  );
  if (!allowed.rows.length) throw new BrowserSyncRefusal("OFFLINE_BROWSER_POS_CASHBOX_NOT_ALLOWED", 403);
}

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
