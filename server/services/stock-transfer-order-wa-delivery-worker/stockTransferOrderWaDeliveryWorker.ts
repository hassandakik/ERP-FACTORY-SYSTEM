/**
 * Phase 5: exactly one immutable, cost-free approved workbook and independently
 * tracked main-GREEN-API delivery to the approval group and destination.
 * Only status='approved' batches can enter this worker.
 *
 * Durable rule: after a network timeout, lost response, process crash, or
 * ambiguous HTTP result, status='uncertain' and NEVER auto-retry.
 */
import { pool } from "../../db";
import { clusterSingletonTick } from "../../lib/clusterJobLease";
import { logger } from "../../lib/logger";
import { readFactoryEdgeConfiguration, shouldStartEdgeBackgroundJobs } from "../../edge/edgeRuntimePolicy.mjs";
import { runWithDatabaseMaintenanceScope } from "../security/databaseScopeRuntimeContext";
import { sendApprovedStockTransferOrderWorkbook } from "../whatsappService";
import {
  MAX_ATTEMPTS,
  approvedWorkbook,
  claimForSend,
  finishSend,
  type DeliveryRow,
} from "./stockTransferOrderWaDeliveryWorkerHelpers";

const INTERVAL_MS = 20_000;
const MAX_PER_SWEEP = 12;
let timer: NodeJS.Timeout | null = null;
let running = false;
const active = new Set<number>();

// prettier-ignore
export function stockTransferOrderWaDeliveryEnabled(): boolean {
  return process.env.STO_WA_PRODUCTION_ACTIVATED === "true" &&
    process.env.STO_WA_DELIVERY_ENABLED !== "false" &&
    process.env.ENABLE_SCHEDULERS !== "false" &&
    shouldStartEdgeBackgroundJobs(readFactoryEdgeConfiguration());
}

export async function quarantineExpiredStockTransferOrderWaClaims(): Promise<number> {
  // A worker may have uploaded successfully and crashed before recording the
  // returned message ID. Never repeat an expired claimed send automatically.
  const result = await pool.query(
    "WITH expired AS (" +
      "UPDATE stock_transfer_order_approval_deliveries d SET status='uncertain'," +
      "claim_token=NULL,claim_expires_at=NULL,updated_at=clock_timestamp()," +
      "last_error='Worker interrupted after send claim; delivery outcome must be verified' " +
      "WHERE d.status='sending' AND d.claim_expires_at < clock_timestamp() " +
      "RETURNING d.company_id,d.batch_id,d.recipient_kind,d.recipient_chat_id,d.id) " +
      "INSERT INTO stock_transfer_order_approval_events(company_id,batch_id,event_type,details) " +
      "SELECT company_id,batch_id,'delivery_uncertain'," +
      "jsonb_build_object('recipientKind',recipient_kind,'recipientChatId',recipient_chat_id," +
      "'deliveryId',id,'reason','worker_interrupted') FROM expired RETURNING id"
  );
  return result.rowCount ?? 0;
}

// prettier-ignore
async function recordSameChatAlias(item: DeliveryRow): Promise<boolean> {
  if (item.recipient_kind !== "destination") return false;
  // An alias must still match the immutable destination selected when the
  // original approval request was created. Never silently redirect an order.
  const frozen = await pool.query<{ frozen_chat: string | null }>(
    "SELECT ev.details->>'destinationRecipientChatId' AS frozen_chat " +
    "FROM stock_transfer_order_approval_events ev " +
    "WHERE ev.company_id=$1 AND ev.batch_id=$2 AND ev.event_type='draft_created' " +
    "ORDER BY ev.id LIMIT 1",
    [item.company_id,item.batch_id]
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
      [item.company_id,item.id,MAX_ATTEMPTS]
    );
    return true;
  }
  const records = await pool.query<{
    recipient_chat_id: string; status: string; provider_message_id: string | null;
    workbook_sha256: string | null; filename: string | null; workbook_storage_key: string | null;
    attempt_count: number;
  }>(
    "SELECT recipient_chat_id,status,provider_message_id,workbook_sha256,filename,workbook_storage_key,attempt_count " +
    "FROM stock_transfer_order_approval_deliveries WHERE company_id=$1 AND batch_id=$2 " +
    "AND recipient_kind='approval_group'",
    [item.company_id,item.batch_id]
  );
  const primary = records.rows[0];
  if (!primary || primary.recipient_chat_id !== item.recipient_chat_id) return false;
  if (primary.status === "verified") {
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
      [item.id,item.company_id]
    );
    return true;
  }
  if (primary.status !== "accepted" || !primary.provider_message_id) {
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
        [item.id,item.company_id,MAX_ATTEMPTS]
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
        [item.id,item.company_id]
      );
    }
    return true; // Always wait for primary rather than send a duplicate.
  }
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
    [item.id,item.company_id,primary.provider_message_id,primary.workbook_sha256,
     primary.filename,primary.workbook_storage_key]
  );
  return true;
}

// prettier-ignore
async function processDelivery(id: number): Promise<void> {
  if (!stockTransferOrderWaDeliveryEnabled() || active.has(id)) return;
  active.add(id);
  try {
    await runWithDatabaseMaintenanceScope("sto_whatsapp_approved_excel_delivery",async()=>{
      const rows=await pool.query<DeliveryRow>(
        "SELECT d.id,d.company_id,d.batch_id,d.recipient_kind,d.recipient_chat_id,d.status,d.attempt_count " +
        "FROM stock_transfer_order_approval_deliveries d " +
        "JOIN stock_transfer_order_approval_batches b ON b.id=d.batch_id AND b.company_id=d.company_id " +
        "WHERE d.id=$1 AND b.status='approved'",[id]
      );
      const item=rows.rows[0];
      if (!item || !["pending","failed"].includes(item.status) || item.attempt_count>=MAX_ATTEMPTS) return;
      if(await recordSameChatAlias(item)) return;
      const workbook=await approvedWorkbook(Number(item.company_id),Number(item.batch_id));
      if (!workbook) return;
      const claim=await claimForSend(item,workbook);
      if(!claim) return;
      let outcome: Awaited<ReturnType<typeof sendApprovedStockTransferOrderWorkbook>>;
      try {
        outcome=await sendApprovedStockTransferOrderWorkbook(
          claim.originalInstanceId,claim.chatId,workbook.buffer,workbook.filename,
          "Approved Stock Transfer Orders — batch " + claim.batchId + " — without cost"
        );
      } catch(e) {
        outcome={outcome:"uncertain",error:e instanceof Error?e.message:"Unexpected upload failure"};
      }
      await finishSend(claim,outcome);
      logger.info("[STO WA] Approved Excel delivery attempt recorded",{
        batchId:claim.batchId,recipientKind:claim.recipientKind,outcome:outcome.outcome,
        attempt:claim.attemptCount,
      });
    });
  } catch(error) {
    logger.error("[STO WA] Approved Excel delivery deferred",{
      deliveryId:id,error:error instanceof Error?error.message:"unknown error",
    });
  } finally {active.delete(id);}
}

// prettier-ignore
export async function sweepStockTransferOrderWaDeliveries(): Promise<number> {
  if (!stockTransferOrderWaDeliveryEnabled() || running) return 0;
  running=true;
  try {
    return await runWithDatabaseMaintenanceScope("sto_whatsapp_excel_delivery_scan",async()=>{
      await quarantineExpiredStockTransferOrderWaClaims();
      const rows=await pool.query<{id:number|string}>(
        "SELECT d.id FROM stock_transfer_order_approval_deliveries d " +
        "JOIN stock_transfer_order_approval_batches b ON b.id=d.batch_id AND b.company_id=d.company_id " +
        "WHERE b.status='approved' AND d.status IN ('pending','failed') " +
        "AND d.available_at<=clock_timestamp() AND d.attempt_count < $1 " +
        "ORDER BY d.batch_id,CASE WHEN d.recipient_kind='approval_group' THEN 0 ELSE 1 END,d.id " +
        "LIMIT $2",
        [MAX_ATTEMPTS,MAX_PER_SWEEP * 4]
      );
      let processed=0;
      for(const item of rows.rows){
        if(processed>=MAX_PER_SWEEP)break;
        await processDelivery(Number(item.id));
        processed++;
      }
      return processed;
    });
  } catch(e) {
    logger.error("[STO WA] Approved Excel delivery sweep failed",{
      error:e instanceof Error?e.message:"unknown error",
    });
    return 0;
  } finally {running=false;}
}

// prettier-ignore
export function queueStockTransferOrderWaDeliveries(batchId:number):void{
  if (!stockTransferOrderWaDeliveryEnabled() || !Number.isSafeInteger(batchId) || batchId<=0) return;
  // The scan owns ordering: approval group first, destination second.
  setImmediate(()=>{void sweepStockTransferOrderWaDeliveries();});
}
// prettier-ignore
export function startStockTransferOrderWaDeliveryWorker():void{
  if(timer || !stockTransferOrderWaDeliveryEnabled())return;
  // One instance sweeps at a time (audit 4.8); the per-row claims stay.
  const tick=clusterSingletonTick("stoWaDeliverySweep",sweepStockTransferOrderWaDeliveries);
  timer=setInterval(()=>{void tick();},INTERVAL_MS);
  timer.unref();
  void sweepStockTransferOrderWaDeliveries();
  logger.info("[STO WA] Approved no-cost Excel delivery worker started");
}

/** Stops scheduling sweeps (graceful shutdown); a later start resumes them. */
export function stopStockTransferOrderWaDeliveryWorker(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
