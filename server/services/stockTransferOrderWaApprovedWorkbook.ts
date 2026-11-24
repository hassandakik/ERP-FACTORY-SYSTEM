// Extracted from ./stockTransferOrderWaDeliveryWorker.ts
import { createHash } from "node:crypto";
import { pool } from "../db";
import { createNoCostExcel } from "./stockTransferNoCostWorkbook";
import { snapshotSha256, validateApprovedOrderNoCostSnapshot } from "./stockTransferOrderApprovedWorkbookSnapshot";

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
export type Rendered = { buffer: Buffer; hash: string; filename: string };

function approvedFileName(destination: string, date: string, batchKey: string): string {
  return (
    "Truck_Trip_" +
    destination.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 70) +
    "_" +
    date +
    "_" +
    batchKey.slice(0, 8) +
    "_approved.xlsx"
  );
}

export async function approvedWorkbook(companyId: number, batchId: number): Promise<Rendered | null> {
  const result = await pool.query<WorkbookRow>(
    "SELECT w.company_id,w.batch_id,b.status,w.snapshot_json,w.snapshot_sha256," +
      "w.workbook_bytes,w.workbook_sha256,w.filename " +
      "FROM stock_transfer_order_approval_workbooks w " +
      "JOIN stock_transfer_order_approval_batches b ON b.company_id=w.company_id AND b.id=w.batch_id " +
      "WHERE w.company_id=$1 AND w.batch_id=$2",
    [companyId, batchId]
  );
  const row = result.rows[0];
  if (!row || row.status !== "approved") return null;
  const snapshot = validateApprovedOrderNoCostSnapshot(row.snapshot_json);
  if (snapshotSha256(snapshot) !== row.snapshot_sha256) {
    throw new Error("Approved Excel snapshot SHA-256 mismatch: refusing WhatsApp send.");
  }
  if (row.workbook_bytes) {
    const bytes = Buffer.from(row.workbook_bytes);
    const hash = createHash("sha256").update(bytes).digest("hex");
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
  });
  if (!Buffer.isBuffer(rendered) || !rendered.length || rendered.length > 15 * 1024 * 1024) {
    throw new Error("Approved Excel file failed size validation.");
  }
  const hash = createHash("sha256").update(rendered).digest("hex");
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
    [companyId, batchId, rendered, hash, filename]
  );
  if (stored.rowCount) return { buffer: rendered, hash, filename };
  // Someone else rendered first; the exact, already-persisted copy wins.
  const after = await pool.query<WorkbookRow>(
    "SELECT w.company_id,w.batch_id,b.status,w.snapshot_json,w.snapshot_sha256," +
      "w.workbook_bytes,w.workbook_sha256,w.filename " +
      "FROM stock_transfer_order_approval_workbooks w " +
      "JOIN stock_transfer_order_approval_batches b ON b.company_id=w.company_id AND b.id=w.batch_id " +
      "WHERE w.company_id=$1 AND w.batch_id=$2",
    [companyId, batchId]
  );
  const persisted = after.rows[0];
  if (
    !persisted ||
    persisted.status !== "approved" ||
    !persisted.workbook_bytes ||
    !persisted.workbook_sha256 ||
    !persisted.filename
  )
    return null;
  const buf = Buffer.from(persisted.workbook_bytes);
  if (createHash("sha256").update(buf).digest("hex") !== persisted.workbook_sha256) {
    throw new Error("Concurrent approved Excel checksum mismatch.");
  }
  return { buffer: buf, hash: persisted.workbook_sha256, filename: persisted.filename };
}
