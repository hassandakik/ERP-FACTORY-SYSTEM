// Extracted from ./stockTransferOrderWhatsAppApprovalBatch.ts
import { sql } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import {
  fail,
  loadLines,
  loadEligibleOrders,
  loadPendingRevisions,
} from "./stockTransferOrderWhatsAppApprovalBatchHelpers";

export type StockTransferOrderApprovalSnapshot = {
  batchId: number;
  batchKey: string;
  transferIds: number[];
  revisionIds: number[];
  destinationLocationId: number;
  status: string;
};

/** Must be executed inside the same transaction that will later approve the revisions. */
// prettier-ignore
export async function assertStockTransferOrderApprovalBatchCurrent(
  tx: DbTransaction,
  companyId: number,
  batchId: number
): Promise<StockTransferOrderApprovalSnapshot> {
  const headers = await tx.execute(sql`
    SELECT id,batch_key,destination_location_id,status,approval_group_chat_id,authorized_phone_e164,created_at
      FROM stock_transfer_order_approval_batches
     WHERE company_id=${companyId} AND id=${batchId}
     FOR UPDATE
  `);
  const header = headers.rows[0] as {
    id: number; batch_key: string; destination_location_id: number; status: string;
    approval_group_chat_id: string; authorized_phone_e164: string; created_at: Date
  } | undefined;
  if (!header || !["draft", "requested"].includes(header.status)) {
    fail("STO_WA_BATCH_INACTIVE", "This approval request is no longer pending.");
  }

  const snapshotItems = await tx.execute(sql`
    SELECT transfer_id,voucher_number_snapshot,item_hash_snapshot,reservation_active
      FROM stock_transfer_order_approval_batch_items
     WHERE company_id=${companyId} AND batch_id=${batchId}
     ORDER BY transfer_id
  `);
  const items = snapshotItems.rows as Array<{
    transfer_id: number; voucher_number_snapshot: string;
    item_hash_snapshot: string; reservation_active: boolean
  }>;
  if (!items.length || items.some((item) => !item.reservation_active)) {
    fail("STO_WA_BATCH_STALE", "The approval batch was released or has no selected orders.");
  }
  const ids = items.map((item) => Number(item.transfer_id));
  const orders = await loadEligibleOrders(tx, companyId, Number(header.destination_location_id), ids, true);
  if (orders.length !== ids.length ||
      orders.some((order, index) => String(order.voucher_number) !== items[index].voucher_number_snapshot)) {
    fail("STO_WA_BATCH_STALE", "An included order was changed, removed or moved to another destination.");
  }
  const currentHashes = await loadLines(tx, ids);
  if (items.some((item) => currentHashes.get(Number(item.transfer_id)) !== item.item_hash_snapshot)) {
    fail("STO_WA_BATCH_STALE", "Order contents changed since the WhatsApp approval request was created.");
  }

  const saved = await tx.execute(sql`
    SELECT revision_id,transfer_id,revision_number_snapshot,payload_hash_snapshot
      FROM stock_transfer_order_approval_batch_revisions
     WHERE company_id=${companyId} AND batch_id=${batchId}
     ORDER BY transfer_id,revision_number_snapshot,revision_id
  `);
  const frozen = (saved.rows as Array<{
    revision_id: number; transfer_id: number;
    revision_number_snapshot: number; payload_hash_snapshot: string | null
  }>).map((r) => [
    Number(r.transfer_id), Number(r.revision_id), Number(r.revision_number_snapshot), r.payload_hash_snapshot,
  ]);
  const current = (await loadPendingRevisions(tx, ids)).map((r) => [
    Number(r.transfer_id), Number(r.revision_id), Number(r.revision_number), r.payload_hash,
  ]);
  if (!frozen.length || JSON.stringify(frozen) !== JSON.stringify(current)) {
    fail("STO_WA_BATCH_STALE", "New, removed or superseded revisions require a refreshed approval request.");
  }

  // Changing or disabling the authorized phone/group invalidates old requests.
  const settings = await tx.execute(sql`
    SELECT enabled,approval_group_chat_id,authorized_phone_e164,
           (updated_at <= ${header.created_at}) AS unchanged
      FROM stock_transfer_order_approval_settings
     WHERE company_id=${companyId}
  `);
  const s = settings.rows[0] as {
    enabled: boolean; approval_group_chat_id: string | null; authorized_phone_e164: string | null; unchanged: boolean
  } | undefined;
  if (!s?.enabled || !s.unchanged ||
      s.approval_group_chat_id !== header.approval_group_chat_id ||
      s.authorized_phone_e164 !== header.authorized_phone_e164) {
    fail("STO_WA_AUTH_CHANGED", "Approval configuration changed. Send a new approval request.");
  }

  // Freeze the destination's second WhatsApp recipient in the immutable
  // draft_created event, and invalidate the request on ANY later routing edit.
  // Phase 5 must use this pinned recipient, never a silently changed setting.
  const audit = await tx.execute(sql`
    SELECT details->>'destinationRecipientChatId' AS destination_chat_id
      FROM stock_transfer_order_approval_events
     WHERE company_id=${companyId} AND batch_id=${batchId} AND event_type='draft_created'
     ORDER BY id LIMIT 1
  `);
  const frozenChatId = (audit.rows[0] as { destination_chat_id: string | null } | undefined)?.destination_chat_id;
  const destination = await tx.execute(sql`
    SELECT chat_id,enabled,(updated_at <= ${header.created_at}) AS unchanged
      FROM stock_transfer_order_destination_recipients
     WHERE company_id=${companyId}
       AND destination_location_id=${Number(header.destination_location_id)}
     FOR SHARE
  `);
  const currentDestination = destination.rows[0] as {
    chat_id: string; enabled: boolean; unchanged: boolean
  } | undefined;
  const matchesFrozenChatIdDestination = () => !frozenChatId || !currentDestination?.enabled || !currentDestination.unchanged ||
    currentDestination.chat_id !== frozenChatId;
  if (matchesFrozenChatIdDestination()) {
    fail("STO_WA_DESTINATION_CHANGED", "Destination WhatsApp recipient changed. Send a new approval request.");
  }
  return {
    batchId: Number(header.id),
    batchKey: String(header.batch_key),
    transferIds: ids,
    revisionIds: frozen.map((r) => Number(r[1])),
    destinationLocationId: Number(header.destination_location_id),
    status: header.status,
  };
}
