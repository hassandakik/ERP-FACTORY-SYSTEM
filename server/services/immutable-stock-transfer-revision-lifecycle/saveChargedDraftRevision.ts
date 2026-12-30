import { sql } from "drizzle-orm";
import { db } from "../../db";
import type { AuditTxHook } from "../../lib/auditTxHook";
import { approveImmutableStockTransferRevision } from "./approveImmutableStockTransferRevision";
import { createImmutableStockTransferRevision } from "./createImmutableStockTransferRevision";
import type {
  CreateImmutableRevisionInput,
  ImmutableRevisionResult,
  ReviewImmutableRevisionResult,
} from "./immutableStockTransferRevisionLifecycleAssertCompanyScope";
import { lifecycleError } from "./immutableStockTransferRevisionQueries";

type ChargedDraftRevisionInput = Omit<CreateImmutableRevisionInput, "pending" | "sourceLocationIdLimit"> & {
  /** What the editor showed; the save is refused when any of it has changed since. */
  voucherId: number;
  chargeRevision: number;
  destinationLocationId: number;
  voucherDate: string;
};

interface ChargedDraftRevisionHooks {
  created: AuditTxHook<ImmutableRevisionResult>;
  approved: (revisionId: number) => AuditTxHook<ReviewImmutableRevisionResult>;
}

/**
 * Records and applies a revision of an optional transfer with draft charges in
 * one transaction. The general approval service combines all pending
 * submissions. A direct draft edit must never approve or supersede someone
 * else's changes, so a pending one refuses the save.
 */
export async function saveChargedDraftRevision(
  input: ChargedDraftRevisionInput,
  hooks: ChargedDraftRevisionHooks
): Promise<ReviewImmutableRevisionResult> {
  return db.transaction(async (tx) => {
    const locked = await tx.execute(sql`
      SELECT s.id FROM stock_transfer_vouchers s JOIN vouchers v ON v.id = s.voucher_id
      WHERE s.id = ${input.transferId} AND v.id = ${input.voucherId} AND v.company_id = ${input.companyId}
        AND v.optional IS TRUE AND v.deleted_at IS NULL AND s.inventory_applied IS FALSE
        AND s.charge_voucher_id IS NULL AND s.charge_posting IS NULL
        AND s.charge_lifecycle->>'status' = 'draft'
        AND s.charge_lifecycle->>'revision' = ${String(input.chargeRevision)}
        AND s.destination_location_id = ${input.destinationLocationId}
        AND v.voucher_date = ${input.voucherDate}::date
      FOR UPDATE OF s, v
    `);
    if (!locked.rows.length) {
      throw lifecycleError("Draft changed. Reload the transfer before revising it.", "STOCK_TRANSFER_REVISION_STALE");
    }
    const pending = await tx.execute(sql`
      SELECT id FROM stock_transfer_revisions WHERE transfer_id = ${input.transferId} AND status = 'pending'
      LIMIT 1 FOR UPDATE
    `);
    if (pending.rows.length) {
      throw lifecycleError("Review pending revisions before editing this draft.", "STOCK_TRANSFER_REVISION_STATUS");
    }
    const created = await createImmutableStockTransferRevision(
      {
        companyId: input.companyId,
        transferId: input.transferId,
        userId: input.userId,
        note: input.note,
        pending: true,
        sourceLocationIdLimit: null,
        items: input.items,
      },
      hooks.created,
      tx
    );
    return approveImmutableStockTransferRevision(
      input.companyId,
      created.revisionId,
      input.userId,
      hooks.approved(created.revisionId),
      tx
    );
  });
}
