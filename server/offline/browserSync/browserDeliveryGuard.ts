import type { PoolClient } from "pg";
import { isBrowserReceiptDate } from "@shared/browserReceiptDate";
import { assertBrowserTransactionInput, BROWSER_RENT_RECEIPT_KIND } from "@shared/browserTransactionInput";
import { buildPosSaleAdvisoryLockKey } from "../../services/pos/posSaleIdempotency";
import { PHASE9_POS_SALE_KIND } from "../../edge/posSaleEnvelope.mjs";
import { BrowserOperationRefusal, type BrowserActor } from "./browserOperationKinds";
import type { BrowserRole } from "./browserPostingAccess";
import {
  BrowserSyncRefusal,
  type BrowserOperationRequest,
  type BrowserReceipt,
  type PreparedOperation,
} from "./browserSyncApplyTypes";

/** The evidence builders must never silently drop a requested side effect. */
export function validateBrowserSubmission(actor: BrowserActor, request: BrowserOperationRequest): void {
  const input = request.input;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
  }
  try {
    assertBrowserTransactionInput(request.kind, input as Record<string, unknown>, actor.companyId);
  } catch (error) {
    if (error instanceof Error && error.message === "OFFLINE_SCOPE_MISMATCH") {
      throw new BrowserSyncRefusal("OFFLINE_SCOPE_MISMATCH", 409);
    }
    throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
  }
  if (request.kind === BROWSER_RENT_RECEIPT_KIND && String((input as Record<string, unknown>).clientRequestId).toLowerCase() !== request.operationId.toLowerCase()) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_DIVERGENT_REPLAY", 409);
  }
  if (
    request.kind === PHASE9_POS_SALE_KIND &&
    "clientSaleId" in input &&
    String(input.clientSaleId).toLowerCase() !== request.operationId.toLowerCase()
  ) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_DIVERGENT_REPLAY", 409);
  }
}

/**
 * Run under the existing transaction and device lock. The browser allocates
 * one monotonically increasing local reference across all its streams. A
 * different operation cannot claim that reference, even on discard. The
 * operation lock also covers retries with a changed device ID.
 */
export async function lockBrowserDelivery(
  client: PoolClient,
  actor: BrowserActor,
  deviceId: string,
  { event }: PreparedOperation
): Promise<BrowserRole> {
  const access = await client.query<BrowserRole>(
    `SELECT c.company_type, r.role, r.pos_view_only, r.assigned_location_id, r.cash_account_id, r.daybook_edit_days,
            (SELECT timezone FROM company_settings WHERE company_id = r.company_id) AS timezone
       FROM user_company_roles r
       JOIN users u ON u.id = r.user_id
       JOIN companies c ON c.id = r.company_id
      WHERE r.user_id = $1 AND r.company_id = $2 AND u.active = true AND c.active = true
      FOR SHARE OF r, u, c`,
    [actor.userId, actor.companyId]
  );
  // This also covers receipt recovery and discard, which never run a posting
  // handler. New writes must still pass that handler's action-specific checks.
  if (access.rows.length !== 1) throw new BrowserSyncRefusal("OFFLINE_BROWSER_ACCESS_REVOKED", 403);
  await client.query("SELECT pg_advisory_xact_lock(hashtext('offline-browser-operation:' || $1))", [
    event.operationId,
  ]);
  const collision = await client.query(
    `SELECT 1 FROM factory_edge_applied_events
      WHERE company_id = $1 AND (
         (site_id = $2::uuid AND local_ref = $3 AND operation_id <> $4::uuid)
         OR (operation_id = $4::uuid AND site_id <> $2::uuid)
      ) LIMIT 1`,
    [actor.companyId, deviceId, event.localRef, event.operationId]
  );
  if (collision.rows.length) throw new BrowserSyncRefusal("OFFLINE_BROWSER_DIVERGENT_REPLAY", 409);
  return access.rows[0];
}

/** A POS sale may have committed in its own transaction before its receipt. */
export async function refuseDiscardOfPostedSale(client: PoolClient, { event }: PreparedOperation): Promise<void> {
  if (event.kind !== PHASE9_POS_SALE_KIND) return;
  // Take the sale service's own lock only when discarding. Holding it across
  // an actual sale would block the service's independent database connection.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
    buildPosSaleAdvisoryLockKey(event.companyId, event.operationId),
  ]);
  const sale = await client.query("SELECT 1 FROM vouchers WHERE company_id = $1 AND client_sale_id = $2 LIMIT 1", [
    event.companyId,
    event.operationId,
  ]);
  if (sale.rows.length) throw new BrowserSyncRefusal("OFFLINE_BROWSER_SALE_UNCONFIRMED", 409);
}

/** Produce evidence from the stored row, including the original owner and device. */
export function bindBrowserReceipt(row: Record<string, unknown>, receipt: BrowserReceipt) {
  const localRef = Number(row.local_ref);
  const companyId = Number(row.company_id);
  const applied = receipt.outcome === "cloud-applied" || receipt.outcome === "already-present";
  const validOutcome = applied
    ? Number.isSafeInteger(receipt.cloudRef) && Number(receipt.cloudRef) > 0 &&
      isBrowserReceiptDate(receipt.businessDate)
    : receipt.outcome === "rejected-conflict" && receipt.cloudRef === null && receipt.businessDate === null;
  if (
    !validOutcome ||
    !Number.isSafeInteger(localRef) || localRef < 1 ||
    !Number.isSafeInteger(companyId) || companyId < 1 ||
    !row.actor_user_id || !row.site_id
  ) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_RECEIPT_INVALID", 409);
  }
  return { ...receipt, companyId, userId: String(row.actor_user_id), deviceId: String(row.site_id), localRef };
}
