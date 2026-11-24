// Extracted from ./stockTransferOrderWaDeliveryWorker.ts
import { pool } from "../db";

export type DeliveryRow = {
  id: number | string;
  company_id: number;
  batch_id: number | string;
  recipient_kind: "approval_group" | "destination";
  recipient_chat_id: string;
  status: string;
  attempt_count: number;
};

async function propagateUnconfirmedPrimary(
  item: DeliveryRow,
  primary: { status: string; attempt_count: number },
  MAX_ATTEMPTS: number
): Promise<void> {
  if (primary.status === "failed" && primary.attempt_count >= MAX_ATTEMPTS) {
    await pool.query(
      "WITH alias AS (UPDATE stock_transfer_order_approval_deliveries d " +
        "SET status='failed',attempt_count=$3,available_at=clock_timestamp()+interval '100 years'," +
        "last_error='Same WhatsApp chat as approval group; its upload exhausted safe retries'," +
        "updated_at=clock_timestamp() " +
        "WHERE d.id=$1 AND d.company_id=$2 AND d.status IN ('pending','failed') " +
        "AND EXISTS (SELECT 1 FROM stock_transfer_order_approval_deliveries p " +
        "WHERE p.company_id=d.company_id AND p.batch_id=d.batch_id " +
        "AND p.recipient_kind='approval_group' AND p.status='failed' AND p.attempt_count >= $3) " +
        "RETURNING d.id,d.company_id,d.batch_id) " +
        "INSERT INTO stock_transfer_order_approval_events(company_id,batch_id,event_type,details) " +
        "SELECT company_id,batch_id,'delivery_failed'," +
        "jsonb_build_object('deliveryId',id,'recipientKind','destination','reason','same_chat_primary_failed') FROM alias",
      [item.id, item.company_id, MAX_ATTEMPTS]
    );
  }
  if (primary.status === "uncertain") {
    await pool.query(
      "WITH alias AS (UPDATE stock_transfer_order_approval_deliveries d " +
        "SET status='uncertain',last_error='Same chat as approval group; first send is uncertain'," +
        "updated_at=clock_timestamp() " +
        "WHERE d.id=$1 AND d.company_id=$2 AND d.status IN ('pending','failed') " +
        "AND EXISTS (SELECT 1 FROM stock_transfer_order_approval_deliveries p " +
        "WHERE p.company_id=d.company_id AND p.batch_id=d.batch_id " +
        "AND p.recipient_kind='approval_group' AND p.status='uncertain') " +
        "RETURNING d.id,d.company_id,d.batch_id) " +
        "INSERT INTO stock_transfer_order_approval_events(company_id,batch_id,event_type,details) " +
        "SELECT company_id,batch_id,'delivery_uncertain'," +
        "jsonb_build_object('deliveryId',id,'recipientKind','destination','reason','same_chat_primary_uncertain') FROM alias",
      [item.id, item.company_id]
    );
  }
}

type PrimaryDelivery = {
  recipient_chat_id: string;
  status: string;
  provider_message_id: string | null;
  workbook_sha256: string | null;
  filename: string | null;
  workbook_storage_key: string | null;
  attempt_count: number;
};

/** Fails the delivery, with an event, when its chat differs from the frozen destination. */
async function refuseChangedDestination(item: DeliveryRow, MAX_ATTEMPTS: number): Promise<boolean> {
  // An alias must still match the immutable destination selected when the
  // original approval request was created. Never silently redirect an order.
  const frozen = await pool.query<{ frozen_chat: string | null }>(
    "SELECT ev.details->>'destinationRecipientChatId' AS frozen_chat " +
      "FROM stock_transfer_order_approval_events ev " +
      "WHERE ev.company_id=$1 AND ev.batch_id=$2 AND ev.event_type='draft_created' " +
      "ORDER BY ev.id LIMIT 1",
    [item.company_id, item.batch_id]
  );
  if (frozen.rows[0]?.frozen_chat !== item.recipient_chat_id) {
    await pool.query(
      "WITH refused AS (UPDATE stock_transfer_order_approval_deliveries " +
        "SET status='failed',attempt_count=$3,available_at=clock_timestamp()+interval '100 years'," +
        "last_error='Recipient no longer matches the originally approved destination'," +
        "updated_at=clock_timestamp() " +
        "WHERE company_id=$1 AND id=$2 AND status IN ('pending','failed') " +
        "RETURNING id,company_id,batch_id) " +
        "INSERT INTO stock_transfer_order_approval_events(company_id,batch_id,event_type,details) " +
        "SELECT company_id,batch_id,'delivery_failed'," +
        "jsonb_build_object('deliveryId',id,'recipientKind','destination'," +
        "'reason','frozen_destination_mismatch') FROM refused",
      [item.company_id, item.id, MAX_ATTEMPTS]
    );
    return true;
  }
  return false;
}

async function copyVerifiedPrimary(item: DeliveryRow): Promise<void> {
  // Admin supplied independently checked evidence that this ONE physical
  // message reached the shared group/destination chat. Never upload twice.
  await pool.query(
    "WITH alias AS (UPDATE stock_transfer_order_approval_deliveries d " +
      "SET status='verified',last_error=NULL,updated_at=clock_timestamp() " +
      "WHERE d.id=$1 AND d.company_id=$2 AND d.status IN ('pending','failed','uncertain') " +
      "AND EXISTS (SELECT 1 FROM stock_transfer_order_approval_deliveries p " +
      "WHERE p.company_id=d.company_id AND p.batch_id=d.batch_id " +
      "AND p.recipient_kind='approval_group' AND p.status='verified') " +
      "RETURNING d.id,d.company_id,d.batch_id) " +
      "INSERT INTO stock_transfer_order_approval_events(company_id,batch_id,event_type,details) " +
      "SELECT company_id,batch_id,'delivery_manually_verified'," +
      "jsonb_build_object('deliveryId',id,'recipientKind','destination'," +
      "'sameChatDeduplicated',true,'source','approval_group_manual_verification') FROM alias",
    [item.id, item.company_id]
  );
}

/** Reuses the approval group's accepted message instead of uploading the workbook twice. */
async function copyAcceptedPrimary(item: DeliveryRow, primary: PrimaryDelivery): Promise<void> {
  await pool.query(
    "WITH alias AS (UPDATE stock_transfer_order_approval_deliveries d " +
      "SET status='accepted',provider_message_id=$3,workbook_sha256=$4,filename=$5," +
      "workbook_storage_key=$6,accepted_at=clock_timestamp(),updated_at=clock_timestamp() " +
      "WHERE id=$1 AND company_id=$2 AND status IN ('pending','failed') " +
      "RETURNING id,company_id,batch_id) " +
      "INSERT INTO stock_transfer_order_approval_events(company_id,batch_id,event_type,details) " +
      "SELECT company_id,batch_id,'delivery_accepted'," +
      "jsonb_build_object('deliveryId',id,'recipientKind','destination'," +
      "'sameChatDeduplicated',true,'sourceMessageId',$3::text) FROM alias",
    [
      item.id,
      item.company_id,
      primary.provider_message_id,
      primary.workbook_sha256,
      primary.filename,
      primary.workbook_storage_key,
    ]
  );
}

export async function recordSameChatAlias(item: DeliveryRow, MAX_ATTEMPTS: number): Promise<boolean> {
  if (item.recipient_kind !== "destination") return false;
  if (await refuseChangedDestination(item, MAX_ATTEMPTS)) return true;
  const records = await pool.query<PrimaryDelivery>(
    "SELECT recipient_chat_id,status,provider_message_id,workbook_sha256,filename,workbook_storage_key,attempt_count " +
      "FROM stock_transfer_order_approval_deliveries WHERE company_id=$1 AND batch_id=$2 " +
      "AND recipient_kind='approval_group'",
    [item.company_id, item.batch_id]
  );
  const primary = records.rows[0];
  if (!primary || primary.recipient_chat_id !== item.recipient_chat_id) return false;
  if (primary.status === "verified") {
    await copyVerifiedPrimary(item);
    return true;
  }
  if (primary.status !== "accepted" || !primary.provider_message_id) {
    await propagateUnconfirmedPrimary(item, primary, MAX_ATTEMPTS);
    return true; // Always wait for primary rather than send a duplicate.
  }
  await copyAcceptedPrimary(item, primary);
  return true;
}
