import { sql } from "drizzle-orm";
import { db } from "../../db";
import { approveImmutableStockTransferRevision } from "./approveImmutableStockTransferRevision";
import { createImmutableStockTransferRevision } from "./createImmutableStockTransferRevision";
import { lifecycleError } from "./immutableStockTransferRevisionQueries";

type CreateArguments = Parameters<typeof createImmutableStockTransferRevision>;
type ApproveArguments = Parameters<typeof approveImmutableStockTransferRevision>;

/** The draft exactly as the editor showed it; any difference refuses the save. */
interface ShownDraft {
  voucherId: number;
  chargeRevision: number;
  destinationLocationId: number;
  voucherDate: string;
}

/**
 * Revise a charged transfer that is still an optional draft, in one
 * transaction. The general approval combines every pending submission, so a
 * draft with one waiting is refused: a direct edit must never approve or
 * supersede someone else's changes.
 */
export async function saveDraftRevision(
  input: Pick<CreateArguments[0], "companyId" | "transferId" | "userId" | "note" | "items">,
  shown: ShownDraft,
  records: { created: CreateArguments[1]; approved: (revisionId: number) => ApproveArguments[3] }
) {
  const { companyId, transferId, userId } = input;
  return db.transaction(async (tx) => {
    const locked = await tx.execute(sql`
      SELECT s.id FROM stock_transfer_vouchers s JOIN vouchers v ON v.id = s.voucher_id
      WHERE s.id = ${transferId} AND v.id = ${shown.voucherId} AND v.company_id = ${companyId}
        AND v.optional IS TRUE AND v.deleted_at IS NULL AND s.inventory_applied IS FALSE
        AND s.charge_voucher_id IS NULL AND s.charge_posting IS NULL
        AND s.charge_lifecycle->>'status' = 'draft'
        AND s.charge_lifecycle->>'revision' = ${String(shown.chargeRevision)}
        AND s.destination_location_id = ${shown.destinationLocationId}
        AND v.voucher_date = ${shown.voucherDate}::date
      FOR UPDATE OF s, v
    `);
    if (!locked.rows.length) {
      throw lifecycleError("Draft changed. Reload the transfer before revising it.", "STOCK_TRANSFER_REVISION_STALE");
    }
    const pending = await tx.execute(sql`
      SELECT id FROM stock_transfer_revisions WHERE transfer_id = ${transferId} AND status = 'pending'
      LIMIT 1 FOR UPDATE
    `);
    if (pending.rows.length) {
      throw lifecycleError("Review pending revisions before editing this draft.", "STOCK_TRANSFER_REVISION_STATUS");
    }
    const { revisionId } = await createImmutableStockTransferRevision(
      { ...input, pending: true, sourceLocationIdLimit: null },
      records.created,
      tx
    );
    return approveImmutableStockTransferRevision(companyId, revisionId, userId, records.approved(revisionId), tx);
  });
}
