import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import { lifecycleError } from "./immutableStockTransferRevisionQueries";

/** The draft as the editor last read it; anything different means the page is out of date. */
interface DraftTransferSeen {
  companyId: number;
  transferId: number;
  voucherId: number;
  chargeRevision: number;
  destinationLocationId: number;
  voucherDate: string;
}

/** Runs `work` in one transaction that holds the draft transfer, unchanged and with no revision waiting for review. */
export async function withLockedDraftTransfer<T>(
  seen: DraftTransferSeen,
  work: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    const locked = await tx.execute(sql`
      SELECT s.id FROM stock_transfer_vouchers s JOIN vouchers v ON v.id = s.voucher_id
      WHERE s.id = ${seen.transferId} AND v.id = ${seen.voucherId} AND v.company_id = ${seen.companyId}
        AND v.optional IS TRUE AND v.deleted_at IS NULL AND s.inventory_applied IS FALSE
        AND s.charge_voucher_id IS NULL AND s.charge_posting IS NULL
        AND s.charge_lifecycle->>'status' = 'draft'
        AND s.charge_lifecycle->>'revision' = ${String(seen.chargeRevision)}
        AND s.destination_location_id = ${seen.destinationLocationId}
        AND v.voucher_date = ${seen.voucherDate}::date
      FOR UPDATE OF s, v
    `);
    if (!locked.rows.length) {
      throw lifecycleError("Draft changed. Reload the transfer before revising it.", "STOCK_TRANSFER_REVISION_STALE");
    }
    const pending = await tx.execute(sql`
      SELECT id FROM stock_transfer_revisions WHERE transfer_id = ${seen.transferId} AND status = 'pending'
      LIMIT 1 FOR UPDATE
    `);
    if (pending.rows.length) {
      throw lifecycleError("Review pending revisions before editing this draft.", "STOCK_TRANSFER_REVISION_STATUS");
    }
    return work(tx);
  });
}
