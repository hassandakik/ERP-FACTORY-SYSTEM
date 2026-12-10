// Extracted from ./stockTransferOrderWhatsAppApprovalBatch.ts
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { type DbTransaction } from "../../db";

const MAX_ORDERS = 100;

export const MAX_REVISIONS = 2000;

// prettier-ignore
export class StockTransferOrderApprovalError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "StockTransferOrderApprovalError";
  }
}

type IdRow = { transfer_id: number; voucher_number: string };

type RevisionRow = {
  transfer_id: number;
  revision_id: number;
  revision_number: number;
  payload_hash: string | null;
};

type LineRow = {
  transfer_id: number;
  line_id: number;
  stock_item_id: number;
  source_location_id: number | null;
  quantity: string;
  rate: string;
  total_amount: string;
};

export function fail(code: string, message: string): never {
  throw new StockTransferOrderApprovalError(code, message);
}

/**
 * Drizzle raw SQL binds a JavaScript number[] as a scalar in this query shape.
 * PostgreSQL then receives e.g. "944" for an integer[] cast and raises 22P02.
 * Build a parameterized ARRAY constructor so every ID is sent as an integer.
 */
// prettier-ignore
export function stockTransferOrderIntegerIdArray(ids: readonly number[]) {
  if (!ids.length) fail("STO_WA_BAD_SELECTION", "At least one transfer order is required.");
  return sql`ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::integer[]`;
}

// prettier-ignore
export function safeIds(ids: readonly number[]): number[] {
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_ORDERS ||
      ids.some((v) => !Number.isSafeInteger(v) || v <= 0) ||
      new Set(ids).size !== ids.length) {
    fail("STO_WA_BAD_SELECTION", "Select 1–100 different Stock Transfer Orders.");
  }
  return [...ids].sort((a, b) => a - b);
}

// prettier-ignore
function lineHashes(rows: readonly LineRow[]): Map<number, string> {
  const lines = new Map<number, string[]>();
  for (const row of rows) {
    const transferId = Number(row.transfer_id);
    const data = lines.get(transferId) ?? [];
    // Explicit ordering and string precision preserve accounting decimals.
    data.push(JSON.stringify([
      Number(row.line_id), Number(row.stock_item_id), Number(row.source_location_id ?? 0),
      String(row.quantity), String(row.rate), String(row.total_amount),
    ]));
    lines.set(transferId, data);
  }
  return new Map(
    [...lines].map(([id, values]) => [
      id, createHash("sha256").update(JSON.stringify(values)).digest("hex"),
    ])
  );
}

export async function loadLines(tx: DbTransaction, transferIds: number[]): Promise<Map<number, string>> {
  const result = await tx.execute(sql`
    SELECT ti.transfer_id, ti.id AS line_id, ti.stock_item_id, ti.source_location_id,
           ti.quantity::text AS quantity, ti.rate::text AS rate,
           ti.total_amount::text AS total_amount
      FROM stock_transfer_items ti
     WHERE ti.transfer_id = ANY(${stockTransferOrderIntegerIdArray(transferIds)})
     ORDER BY ti.transfer_id, ti.stock_item_id, ti.source_location_id, ti.id
  `);
  return lineHashes(result.rows as LineRow[]);
}

// prettier-ignore
export async function loadEligibleOrders(tx: DbTransaction, companyId: number, destinationId: number, transferIds: number[], lock: boolean) {
  const query = sql`
    SELECT t.id AS transfer_id, v.voucher_number
      FROM stock_transfer_vouchers t
      JOIN vouchers v ON v.id=t.voucher_id
     WHERE v.company_id=${companyId}
       AND v.deleted_at IS NULL
       AND v.voucher_type='Stock Transfer'
       AND t.workflow_origin='stock_transfer_order'
       AND t.destination_location_id=${destinationId}
       AND t.id=ANY(${stockTransferOrderIntegerIdArray(transferIds)})
     ORDER BY t.id
  `;
  // Consistent lock order keeps concurrent batch creation serialized. The
  // immutable revision service also locks the stock_transfer_vouchers row.
  // Only the stock_transfer_vouchers row needs the approval serialization
  // lock. Locking the linked posted voucher adds an unnecessary financial-row
  // UPDATE lock and may hit stricter posted-voucher security/fiscal guards.
  // All voucher fields are still verified by the join and frozen snapshot.
  const result = await tx.execute(lock ? sql`${query} FOR UPDATE OF t` : query);
  return result.rows as IdRow[];
}

export async function loadPendingRevisions(tx: DbTransaction, transferIds: number[]): Promise<RevisionRow[]> {
  const result = await tx.execute(sql`
    SELECT r.transfer_id, r.id AS revision_id, r.revision_number,
           r.payload_hash
      FROM stock_transfer_revisions r
     WHERE r.transfer_id=ANY(${stockTransferOrderIntegerIdArray(transferIds)})
       AND r.status='pending'
     ORDER BY r.transfer_id, r.revision_number, r.id
  `);
  return result.rows as RevisionRow[];
}

export type CreateStockTransferOrderApprovalDraftInput = {
  companyId: number;
  destinationLocationId: number;
  transferIds: number[];
  actorUserId: string;
};

export type StockTransferOrderApprovalDraft = {
  batchId: number;
  batchKey: string;
  destinationLocationId: number;
  transferCount: number;
  revisionCount: number;
  approvalGroupChatId: string;
};
