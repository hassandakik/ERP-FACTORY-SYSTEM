/**
 * Standalone browser offline mode (Phase 14): applies one operation a laptop's
 * browser recorded while offline, directly in the cloud, exactly once.
 *
 * It reuses the Phase 9 replay machinery unchanged: the evidence envelope and
 * its validator, the per-kind handlers (authorize → apply → verify) and the
 * immutable receipt table `factory_edge_applied_events`. The browser device id
 * takes the place of a factory site id, so records the browser created offline
 * (local ids from 1,000,000,000) are resolved through their own receipts, as
 * LAN records are.
 *
 * Rules:
 * - the signed-in user and company are the actor; the browser cannot name them;
 * - the same operation id returns its stored receipt (lost acknowledgement),
 *   and a different payload under that id is refused;
 * - a device id belongs to one user in one company, and never to a factory site;
 * - a cloud disagreement rolls back and is reported as a conflict: the cloud is
 *   never overwritten. Only an Admin or Developer may approve a conflict code
 *   the kind declares overridable; anything else is discarded by the user;
 * - the receipt and writes share a transaction except POS, where the sale
 *   service commits independently using the operation ID as its retry key.
 */
import type { PoolClient } from "pg";
import { pool } from "../../db";
import { type BrowserActor } from "./browserOperationKinds";
import { bindBrowserReceipt } from "./browserDeliveryGuard";
import { UUID } from "./browserSyncApplyPrepare";
import { BrowserSyncRefusal, type BrowserReceipt, type PreparedOperation } from "./browserSyncApplyTypes";
export async function browserSyncInstalled(client: Pick<PoolClient, "query"> = pool): Promise<boolean> {
  const found = await client.query(
    `SELECT to_regclass('public.factory_edge_applied_events') IS NOT NULL
        AND to_regclass('public.factory_edge_stock_item_map') IS NOT NULL AS ready`
  );
  return found.rows[0]?.ready === true;
}

function receiptOf(row: Record<string, unknown>, replayed: boolean): BrowserReceipt {
  return {
    operationId: String(row.operation_id),
    kind: String(row.operation_kind),
    outcome: row.outcome as BrowserReceipt["outcome"],
    cloudRef: row.cloud_ref == null ? null : Number(row.cloud_ref),
    businessDate: row.business_date == null ? null : String(row.business_date).slice(0, 10),
    replayed,
  };
}

const RECEIPT_COLUMNS = `site_id::text AS site_id, company_id, actor_user_id,
  operation_id::text AS operation_id, operation_kind, outcome, cloud_ref,
  business_date::text AS business_date, payload_sha256, local_ref`;

/** The stored outcome of this operation, or a refusal if the id was reused with different content. */
export async function priorReceipt(
  client: PoolClient,
  actor: BrowserActor,
  deviceId: string,
  prepared: PreparedOperation,
  browser: boolean
): Promise<BrowserReceipt | null> {
  const prior = await client.query(
    `SELECT ${RECEIPT_COLUMNS} FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND operation_id = $2::uuid AND company_id = $3 AND actor_user_id = $4`,
    [deviceId, prepared.event.operationId, actor.companyId, actor.userId]
  );
  if (!prior.rows.length) return null;
  const row = prior.rows[0];
  if (
    row.payload_sha256 !== prepared.event.payloadSha256 ||
    row.operation_kind !== prepared.event.kind ||
    Number(row.local_ref) !== prepared.event.localRef
  ) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_DIVERGENT_REPLAY", 409);
  }
  const receipt = receiptOf(row, true);
  return browser ? bindBrowserReceipt(row, receipt) : receipt;
}

export async function insertReceipt(
  client: PoolClient,
  deviceId: string,
  prepared: PreparedOperation,
  result: { outcome: BrowserReceipt["outcome"]; cloudRef: number | null; businessDate: string | null },
  browser: boolean
): Promise<BrowserReceipt> {
  const next = await client.query(
    `SELECT COALESCE(max(sequence), 0) + 1 AS next FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND stream = $2`,
    [deviceId, prepared.stream]
  );
  const e = prepared.event;
  const inserted = await client.query(
    `INSERT INTO factory_edge_applied_events
       (site_id, stream, sequence, operation_id, company_id, actor_user_id, operation_kind,
        local_ref, cloud_ref, payload_sha256, business_date, outcome)
     VALUES ($1::uuid, $2, $3::bigint, $4::uuid, $5, $6, $7, $8, $9, $10, $11::date, $12)
     RETURNING ${RECEIPT_COLUMNS}`,
    [
      deviceId,
      prepared.stream,
      String(next.rows[0].next),
      e.operationId,
      e.companyId,
      e.actorUserId,
      e.kind,
      e.localRef,
      result.cloudRef,
      e.payloadSha256,
      result.businessDate,
      result.outcome,
    ]
  );
  const receipt = receiptOf(inserted.rows[0], false);
  return browser ? bindBrowserReceipt(inserted.rows[0], receipt) : receipt;
}

/** Receipts this user's device already has: recovers acknowledgements lost in transit. */
export async function listBrowserReceipts(
  actor: BrowserActor,
  deviceId: string,
  operationIds: string[]
): Promise<BrowserReceipt[]> {
  if (!UUID.test(deviceId) || operationIds.length > 500 || operationIds.some((id) => !UUID.test(id))) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_REQUEST_INVALID", 400);
  }
  if (operationIds.length === 0) return [];
  const found = await pool.query(
    `SELECT ${RECEIPT_COLUMNS} FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND company_id = $2 AND actor_user_id = $3 AND operation_id = ANY($4::uuid[])
        AND EXISTS (
          SELECT 1 FROM user_company_roles r
            JOIN users u ON u.id = r.user_id
            JOIN companies c ON c.id = r.company_id
           WHERE r.company_id = $2 AND r.user_id = $3 AND u.active = true AND c.active = true
        )`,
    [deviceId.toLowerCase(), actor.companyId, actor.userId, operationIds.map((id) => id.toLowerCase())]
  );
  return found.rows.map((row) => bindBrowserReceipt(row, receiptOf(row, true)));
}
