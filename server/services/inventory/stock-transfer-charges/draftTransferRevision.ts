import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import {
  approveImmutableStockTransferRevision,
  createImmutableStockTransferRevision,
  type ImmutableRevisionResult,
  type ReviewImmutableRevisionResult,
} from "../../immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";

interface DraftRevision {
  companyId: number;
  transferId: number;
  userId: string;
  voucherId: number;
  chargeRevision: number;
  destinationLocationId: number;
  voucherDate: string;
  note?: string | null;
  items: Parameters<typeof createImmutableStockTransferRevision>[0]["items"];
}

/** What the caller records on the revision's transaction, so that a failed record rolls it back. */
interface DraftRevisionRecords {
  created: (tx: DbTransaction, written: ImmutableRevisionResult) => Promise<void>;
  approved: (revisionId: number) => (tx: DbTransaction, written: ReviewImmutableRevisionResult) => Promise<void>;
}

/** Locks the draft as the editor saw it, and refuses one that changed or still has revisions to review. */
async function lockUnchangedDraft(tx: DbTransaction, draft: DraftRevision) {
  const locked = await tx.execute(sql`
    SELECT s.id FROM stock_transfer_vouchers s JOIN vouchers v ON v.id = s.voucher_id
    WHERE s.id = ${draft.transferId} AND v.id = ${draft.voucherId} AND v.company_id = ${draft.companyId}
      AND v.optional IS TRUE AND v.deleted_at IS NULL AND s.inventory_applied IS FALSE
      AND s.charge_voucher_id IS NULL AND s.charge_posting IS NULL
      AND s.charge_lifecycle->>'status' = 'draft'
      AND s.charge_lifecycle->>'revision' = ${String(draft.chargeRevision)}
      AND s.destination_location_id = ${draft.destinationLocationId}
      AND v.voucher_date = ${draft.voucherDate}::date
    FOR UPDATE OF s, v
  `);
  if (!locked.rows.length) {
    throw Object.assign(new Error("Draft changed. Reload the transfer before revising it."), {
      code: "STOCK_TRANSFER_REVISION_STALE",
    });
  }
  const pending = await tx.execute(sql`
    SELECT id FROM stock_transfer_revisions WHERE transfer_id = ${draft.transferId} AND status = 'pending'
    LIMIT 1 FOR UPDATE
  `);
  if (pending.rows.length) {
    throw Object.assign(new Error("Review pending revisions before editing this draft."), {
      code: "STOCK_TRANSFER_REVISION_STATUS",
    });
  }
}

/** Creates and approves one revision of a charged draft in a single transaction. */
export function saveDraftTransferRevision(draft: DraftRevision, records: DraftRevisionRecords) {
  const { companyId, transferId, userId, note, items } = draft;
  return db.transaction(async (tx) => {
    await lockUnchangedDraft(tx, draft);
    const { revisionId } = await createImmutableStockTransferRevision(
      { companyId, transferId, userId, note, pending: true, sourceLocationIdLimit: null, items },
      records.created,
      tx
    );
    return approveImmutableStockTransferRevision(companyId, revisionId, userId, records.approved(revisionId), tx);
  });
}
