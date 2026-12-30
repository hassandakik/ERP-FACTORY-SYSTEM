// Extracted from ./stockTransferOrderWaDeliveryWorker.ts
import { loadCompanyExcelAppearance } from "../excelAppearanceSettings";
import { sha256Hex } from "../../lib/sha256";
import { randomUUID } from "node:crypto";
import { pool } from "../../db";
import { createNoCostExcel } from "../stockTransferNoCostWorkbook";
import {
  snapshotSha256,
  validateApprovedOrderNoCostSnapshot,
} from "../shared/stockTransferOrderApprovedWorkbookSnapshot";

export const MAX_ATTEMPTS = 3;

const CLAIM_SECONDS = 150;

type WorkbookRow = {
  company_id: number;
  batch_id: number | string;
  status: string;
  snapshot_json: unknown;
  snapshot_sha256: string;
  workbook_bytes: Buffer | null;
  workbook_sha256: string | null;
  filename: string | null;
};

type Rendered = { buffer: Buffer; hash: string; filename: string };

export type DeliveryRow = {
  id: number | string;
  company_id: number;
  batch_id: number | string;
  recipient_kind: "approval_group" | "destination";
  recipient_chat_id: string;
  status: string;
  attempt_count: number;
};

type Claim = {
  id: number;
  companyId: number;
  batchId: number;
  chatId: string;
  recipientKind: "approval_group" | "destination";
  claimToken: string;
  originalInstanceId: string;
  attemptCount: number;
};

// prettier-ignore
function approvedFileName(destination: string, date: string, batchKey: string): string {
  return "Truck_Trip_" + destination.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 70) +
    "_" + date + "_" + batchKey.slice(0, 8) + "_approved.xlsx";
}

// prettier-ignore
export async function approvedWorkbook(companyId: number, batchId: number): Promise<Rendered | null> {
  const result = await pool.query<WorkbookRow>(
    "SELECT w.company_id,w.batch_id,b.status,w.snapshot_json,w.snapshot_sha256," +
    "w.workbook_bytes,w.workbook_sha256,w.filename " +
    "FROM stock_transfer_order_approval_workbooks w " +
    "JOIN stock_transfer_order_approval_batches b ON b.company_id=w.company_id AND b.id=w.batch_id " +
    "WHERE w.company_id=$1 AND w.batch_id=$2",
    [companyId,batchId]
  );
  const row = result.rows[0];
  if (!row || row.status !== "approved") return null;
  const snapshot = validateApprovedOrderNoCostSnapshot(row.snapshot_json);
  if (snapshotSha256(snapshot) !== row.snapshot_sha256) {
    throw new Error("Approved Excel snapshot SHA-256 mismatch: refusing WhatsApp send.");
  }
  if (row.workbook_bytes) {
    const bytes = Buffer.from(row.workbook_bytes);
    const hash = sha256Hex(bytes);
    if (!row.workbook_sha256 || !row.filename || hash !== row.workbook_sha256) {
      throw new Error("Previously rendered approved Excel checksum mismatch.");
    }
    return { buffer: bytes, hash, filename: row.filename };
  }
  const rendered = await createNoCostExcel({
    companyName: snapshot.companyName,
    destinationName: snapshot.destinationName,
    transferDate: snapshot.transferDate,
    items: snapshot.items,
    batchReference: snapshot.batchKey,
    approvedOrders: snapshot.orderNumbers,
    appearance: await loadCompanyExcelAppearance(companyId),
  });
  if (!Buffer.isBuffer(rendered) || !rendered.length || rendered.length > 15 * 1024 * 1024) {
    throw new Error("Approved Excel file failed size validation.");
  }
  const hash = sha256Hex(rendered);
  const filename = approvedFileName(snapshot.destinationName, snapshot.transferDate, snapshot.batchKey);
  // The first renderer wins. Other workers re-read identical persisted bytes.
  const stored = await pool.query<WorkbookRow>(
    "UPDATE stock_transfer_order_approval_workbooks w " +
      "SET workbook_bytes=$3,workbook_sha256=$4,filename=$5,rendered_at=clock_timestamp() " +
      "WHERE w.company_id=$1 AND w.batch_id=$2 AND w.workbook_bytes IS NULL " +
      "AND EXISTS (SELECT 1 FROM stock_transfer_order_approval_batches b " +
      "WHERE b.company_id=w.company_id AND b.id=w.batch_id AND b.status='approved') " +
      "RETURNING w.company_id,w.batch_id,'approved'::text AS status,w.snapshot_json,w.snapshot_sha256," +
      "w.workbook_bytes,w.workbook_sha256,w.filename",
    [companyId,batchId,rendered,hash,filename]
  );
  if (stored.rowCount) return { buffer: rendered, hash, filename };
  // Someone else rendered first; the exact, already-persisted copy wins.
  const after = await pool.query<WorkbookRow>(
    "SELECT w.company_id,w.batch_id,b.status,w.snapshot_json,w.snapshot_sha256," +
      "w.workbook_bytes,w.workbook_sha256,w.filename " +
      "FROM stock_transfer_order_approval_workbooks w " +
      "JOIN stock_transfer_order_approval_batches b ON b.company_id=w.company_id AND b.id=w.batch_id " +
      "WHERE w.company_id=$1 AND w.batch_id=$2",
    [companyId,batchId]
  );
  const persisted = after.rows[0];
  if (!persisted || persisted.status !== "approved" || !persisted.workbook_bytes ||
      !persisted.workbook_sha256 || !persisted.filename) return null;
  const buf = Buffer.from(persisted.workbook_bytes);
  if (sha256Hex(buf) !== persisted.workbook_sha256) {
    throw new Error("Concurrent approved Excel checksum mismatch.");
  }
  return { buffer: buf, hash: persisted.workbook_sha256, filename: persisted.filename };
}

// prettier-ignore
export async function claimForSend(row: DeliveryRow, workbook: Rendered): Promise<Claim | null> {
  const claimToken = randomUUID();
  const result = await pool.query<{
    id: number | string; company_id: number; batch_id: number | string;
    recipient_kind: "approval_group"|"destination";
    recipient_chat_id: string; attempt_count: number; whatsapp_instance_id: string;
  }>(
    "UPDATE stock_transfer_order_approval_deliveries d SET " +
    "status='sending',claim_token=$2::uuid,claim_expires_at=clock_timestamp()+($3::int * interval '1 second')," +
    "attempt_count=attempt_count+1,workbook_sha256=$4,filename=$5," +
    "workbook_storage_key=$6,updated_at=clock_timestamp(),last_error=NULL " +
    "FROM stock_transfer_order_approval_batches b " +
    "WHERE d.id=$1 AND d.company_id=b.company_id AND d.batch_id=b.id " +
    "AND b.status='approved' AND b.whatsapp_instance_id IS NOT NULL " +
    "AND d.recipient_chat_id = CASE WHEN d.recipient_kind='approval_group' " +
    "THEN b.approval_group_chat_id ELSE (" +
    "SELECT ev.details->>'destinationRecipientChatId' " +
    "FROM stock_transfer_order_approval_events ev " +
    "WHERE ev.company_id=b.company_id AND ev.batch_id=b.id " +
    "AND ev.event_type='draft_created' ORDER BY ev.id LIMIT 1) END " +
    "AND d.status IN ('pending','failed') AND d.available_at<=clock_timestamp() " +
    "AND d.attempt_count < $7 " +
    "RETURNING d.id,d.company_id,d.batch_id,d.recipient_kind,d.recipient_chat_id," +
    "d.attempt_count,b.whatsapp_instance_id",
    [row.id,claimToken,CLAIM_SECONDS,workbook.hash,workbook.filename,
     "sto-wa-db:" + row.batch_id,MAX_ATTEMPTS]
  );
  const c=result.rows[0];if (!c) return null;
  return { id:Number(c.id),companyId:Number(c.company_id),batchId:Number(c.batch_id),
    chatId:c.recipient_chat_id,recipientKind:c.recipient_kind,claimToken,
    originalInstanceId:c.whatsapp_instance_id,attemptCount:c.attempt_count };
}

// prettier-ignore
export async function finishSend(claim: Claim, outcome: {
  outcome: "accepted" | "failed" | "uncertain"; idMessage?: string; error?: string;
}): Promise<void> {
  // Status and append-only event must commit together. If DB dies after a
  // successful HTTP response, the claim expires to uncertain, never duplicate.
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const status=outcome.outcome;
    const completed=await client.query(
      "UPDATE stock_transfer_order_approval_deliveries SET " +
      "status=$4,provider_message_id=$5,last_error=$6,accepted_at=" +
      "CASE WHEN $4='accepted' THEN clock_timestamp() ELSE NULL END," +
      "claim_token=NULL,claim_expires_at=NULL,updated_at=clock_timestamp()," +
      "available_at=clock_timestamp()+ (LEAST(3600,60 * power(2,LEAST(attempt_count,5))) * interval '1 second') " +
      "WHERE id=$1 AND company_id=$2 AND claim_token=$3::uuid AND status='sending' " +
      "RETURNING id",
      [claim.id,claim.companyId,claim.claimToken,status,
       status==="accepted"?outcome.idMessage??null:null,
       status==="accepted"?null:String(outcome.error??"GREEN API rejected the file").slice(0,300)]
    );
    if (!completed.rowCount) { await client.query("ROLLBACK"); return; }
    await client.query(
      "INSERT INTO stock_transfer_order_approval_events " +
      "(company_id,batch_id,event_type,whatsapp_instance_id,provider_message_id,details) " +
      "VALUES($1,$2,$3,$4,$5,$6::jsonb)",
      [claim.companyId,claim.batchId,
       status==="accepted"?"delivery_accepted":status==="failed"?"delivery_failed":"delivery_uncertain",
       claim.originalInstanceId,status==="accepted"?outcome.idMessage??null:null,
       JSON.stringify({deliveryId:claim.id,recipientKind:claim.recipientKind,
         recipientChatId:claim.chatId,attempt:claim.attemptCount,reason:outcome.error??null})]
    );
    await client.query("COMMIT");
  } catch(e) {await client.query("ROLLBACK");throw e;} finally {client.release();}
}
