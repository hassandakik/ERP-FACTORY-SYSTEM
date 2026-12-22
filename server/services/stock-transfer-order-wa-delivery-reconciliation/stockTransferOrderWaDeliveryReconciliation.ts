/**
 * Phase 6: auditable, administrator-only reconciliation of Stock Transfer Order
 * WhatsApp Excel deliveries. No voucher, stock, journal or approval mutations.
 *
 * A timed-out upload may have reached WhatsApp; manual retry requires explicit
 * administrator review of BOTH the chat and provider history. Concurrency is
 * controlled by PostgreSQL locks, not browser state.
 */
import { pool } from "../../db";
import { logger } from "../../lib/logger";

import {
  parseStockTransferOrderDeliveryReconciliation,
  type DeliveryRecipientKind,
  StockTransferOrderDeliveryReconciliationError,
} from "./stockTransferOrderWaReconciliationPolicy";
import { defined } from "@shared/defined";
export { StockTransferOrderDeliveryReconciliationError } from "./stockTransferOrderWaReconciliationPolicy";
const reject = (status: number, message: string): never => {
  throw new StockTransferOrderDeliveryReconciliationError(status, message);
};

type ReconciliationParams = {
  companyId: number;
  batchId: number;
  recipientKind: DeliveryRecipientKind;
  actorId: string;
  payload: unknown;
};
type ReconciliationResult = {
  ok: true;
  status: string;
  recipientKind: DeliveryRecipientKind;
  batchId: number;
  sameChatReconciled: boolean;
  manualRetryCount: number;
};
type ReconciliationInput = ReturnType<typeof parseStockTransferOrderDeliveryReconciliation>;
type BatchHeader = {
  id: string | number;
  status: string;
  approval_group_chat_id: string;
  whatsapp_instance_id: string | null;
};
type DeliveryRecord = {
  id: number | string;
  recipient_kind: DeliveryRecipientKind;
  recipient_chat_id: string;
  status: string;
  attempt_count: number;
  manual_retry_count: number;
  provider_message_id: string | null;
};

function assertValidReconciliationParams({ companyId, batchId, recipientKind, actorId }: ReconciliationParams): void {
  if (
    !Number.isSafeInteger(companyId) ||
    companyId < 1 ||
    !Number.isSafeInteger(batchId) ||
    batchId < 1 ||
    !["approval_group", "destination"].includes(recipientKind) ||
    !actorId ||
    actorId.length > 255
  ) {
    reject(400, "Invalid company, approval batch, recipient or administrator.");
  }
}

/** The locked delivery record to reconcile, its group/destination pair, and whether both share one chat. */
function reconcilableDelivery(
  records: DeliveryRecord[],
  recipientKind: DeliveryRecipientKind,
  input: ReconciliationInput
) {
  const row = records.find((x) => x.recipient_kind === recipientKind);
  const primary = records.find((x) => x.recipient_kind === "approval_group");
  const other = records.find((x) => x.recipient_kind === "destination");
  if (!row || !primary || !other) return reject(409, "Both frozen WhatsApp delivery records must exist.");
  const sameChat = primary.recipient_chat_id === other.recipient_chat_id;
  assertDeliveryReconcilable({ row, other, sameChat }, recipientKind, input);
  return { row, primary, other, sameChat };
}

function assertDeliveryReconcilable(
  { row, other, sameChat }: { row: DeliveryRecord; other: DeliveryRecord; sameChat: boolean },
  recipientKind: DeliveryRecipientKind,
  input: ReconciliationInput
): void {
  if (sameChat && recipientKind === "destination") {
    reject(409, "These recipients are the same chat. Reconcile the approval-group record only.");
  }
  if (row.status !== input.expectedStatus) {
    reject(409, "Delivery status changed. Refresh and review the latest outcome before proceeding.");
  }
  if (row.provider_message_id) {
    reject(409, "GREEN API already returned a message ID. Do not retry or override this file.");
  }
  if (sameChat && other.status === "sending") {
    reject(409, "A same-chat delivery is being processed; retry after its outcome is known.");
  }
  if (input.action === "authorize_retry" && Number(row.manual_retry_count) >= 3) {
    reject(409, "Manual retry authorization limit reached. This delivery needs engineering review.");
  }
}

function assertFrozenRecipients(
  frozenDest: string | null | undefined,
  header: BatchHeader,
  pair: { primary: DeliveryRecord; other: DeliveryRecord }
): void {
  if (
    !frozenDest ||
    pair.other.recipient_chat_id !== frozenDest ||
    pair.primary.recipient_chat_id !== header.approval_group_chat_id ||
    !header.whatsapp_instance_id
  ) {
    reject(
      409,
      "Original approval recipient or WhatsApp instance differs from the frozen batch; manual reconciliation refused."
    );
  }
}

function reconciliationDetail(
  input: ReconciliationInput,
  recipientKind: DeliveryRecipientKind,
  row: DeliveryRecord,
  actor: string,
  sameChat: boolean
) {
  return {
    action: input.action,
    recipientKind,
    recipientChatId: row.recipient_chat_id,
    deliveryId: Number(row.id),
    priorStatus: row.status,
    reason: input.reason,
    administratorId: actor,
    checkedWhatsApp: true,
    checkedProvider: true,
    confirmedDelivered: input.confirmedDelivered,
    confirmedNotDelivered: input.confirmedNotDelivered,
    acknowledgeDuplicateRisk: input.acknowledgeDuplicateRisk,
    sameChat,
  };
}

export async function reconcileStockTransferOrderWaDelivery(
  params: ReconciliationParams
): Promise<ReconciliationResult> {
  const { companyId, batchId, recipientKind, actorId } = params;
  assertValidReconciliationParams(params);
  const input = parseStockTransferOrderDeliveryReconciliation(params.payload);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const batch = await client.query<BatchHeader>(
      "SELECT id,status,approval_group_chat_id,whatsapp_instance_id " +
        "FROM stock_transfer_order_approval_batches WHERE company_id=$1 AND id=$2 FOR UPDATE",
      [companyId, batchId]
    );
    const header = batch.rows[0];
    if (!header) return reject(404, "This Stock Transfer Order approval batch was not found.");
    if (header.status !== "approved")
      return reject(409, "Only fully approved Stock Transfer Order batches can reconcile Excel delivery.");

    // Lock both records in a stable order, protecting against concurrent
    // administration and avoiding two overlapping actions on the same batch.
    const records = await client.query<DeliveryRecord>(
      "SELECT id,recipient_kind,recipient_chat_id,status,attempt_count,manual_retry_count,provider_message_id " +
        "FROM stock_transfer_order_approval_deliveries " +
        "WHERE company_id=$1 AND batch_id=$2 ORDER BY recipient_kind FOR UPDATE",
      [companyId, batchId]
    );
    const { row, primary, other, sameChat } = reconcilableDelivery(records.rows, recipientKind, input);
    const original = await client.query<{ chat_id: string | null }>(
      "SELECT details->>'destinationRecipientChatId' AS chat_id " +
        "FROM stock_transfer_order_approval_events " +
        "WHERE company_id=$1 AND batch_id=$2 AND event_type='draft_created' ORDER BY id LIMIT 1",
      [companyId, batchId]
    );
    assertFrozenRecipients(original.rows[0]?.chat_id, header, { primary, other });

    const actor = String(actorId);
    const detail = reconciliationDetail(input, recipientKind, row, actor, sameChat);
    const next = input.action === "verify_delivered" ? "verified" : "pending";
    const updated = await client.query<{ manual_retry_count: number }>(
      input.action === "verify_delivered"
        ? "UPDATE stock_transfer_order_approval_deliveries SET status='verified'," +
            "claim_token=NULL,claim_expires_at=NULL,last_error=NULL," +
            "updated_at=clock_timestamp() " +
            "WHERE company_id=$1 AND batch_id=$2 AND recipient_kind=$3 AND status=$4 " +
            "RETURNING manual_retry_count"
        : "UPDATE stock_transfer_order_approval_deliveries SET status='pending'," +
            "attempt_count=0,manual_retry_count=manual_retry_count+1," +
            "available_at=clock_timestamp(),claim_token=NULL,claim_expires_at=NULL," +
            "last_error=NULL,updated_at=clock_timestamp() " +
            "WHERE company_id=$1 AND batch_id=$2 AND recipient_kind=$3 AND status=$4 " +
            "AND manual_retry_count < 3 RETURNING manual_retry_count",
      [companyId, batchId, recipientKind, row.status]
    );
    if (updated.rowCount !== 1) return reject(409, "Delivery was reconciled concurrently. Refresh the status.");
    await client.query(
      "INSERT INTO stock_transfer_order_approval_events" +
        "(company_id,batch_id,event_type,whatsapp_instance_id,details) " +
        "VALUES($1,$2,$3,$4,$5::jsonb)",
      [
        companyId,
        batchId,
        next === "verified" ? "delivery_manually_verified" : "delivery_manual_retry",
        header.whatsapp_instance_id,
        JSON.stringify(detail),
      ]
    );
    // A destination and group may point to one physical WhatsApp chat. Do
    // not enqueue a duplicate file or show conflicting delivery conclusions.
    const matchesSameChatRecipientKind = () => sameChat && recipientKind === "approval_group" && ["pending", "failed", "uncertain"].includes(other.status);
    if (matchesSameChatRecipientKind()) {
      const alias = await client.query(
        next === "verified"
          ? "UPDATE stock_transfer_order_approval_deliveries " +
              "SET status='verified',claim_token=NULL,claim_expires_at=NULL,last_error=NULL," +
              "updated_at=clock_timestamp() " +
              "WHERE company_id=$1 AND batch_id=$2 AND recipient_kind='destination' " +
              "AND status IN ('pending','failed','uncertain') RETURNING id"
          : "UPDATE stock_transfer_order_approval_deliveries " +
              "SET status='pending',attempt_count=0,available_at=clock_timestamp()," +
              "claim_token=NULL,claim_expires_at=NULL,last_error=NULL,updated_at=clock_timestamp() " +
              "WHERE company_id=$1 AND batch_id=$2 AND recipient_kind='destination' " +
              "AND status IN ('pending','failed','uncertain') RETURNING id",
        [companyId, batchId]
      );
      if (alias.rowCount) {
        const resolveNextVerifiedDeliveryManually = () => next === "verified" ? "delivery_manually_verified" : "delivery_manual_retry";
        await client.query(
          "INSERT INTO stock_transfer_order_approval_events" +
            "(company_id,batch_id,event_type,whatsapp_instance_id,details) " +
            "VALUES($1,$2,$3,$4,$5::jsonb)",
          [
            companyId,
            batchId,
            resolveNextVerifiedDeliveryManually(),
            header.whatsapp_instance_id,
            JSON.stringify({
              ...detail,
              recipientKind: "destination",
              deliveryId: Number(other.id),
              sameChatDeduplicated: true,
            }),
          ]
        );
      }
    }
    await client.query("COMMIT");
    logger.info("[STO WA] Administrator reconciled cost-free Excel delivery", {
      batchId,
      companyId,
      actorId: actor,
      recipientKind,
      action: input.action,
      sameChatReconciled: sameChat,
    });
    return {
      ok: true,
      status: next,
      recipientKind,
      batchId,
      sameChatReconciled: sameChat,
      manualRetryCount: Number(defined(updated.rows[0], "updated delivery row").manual_retry_count),
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* connection already closed */
    }
    throw error;
  } finally {
    client.release();
  }
}
