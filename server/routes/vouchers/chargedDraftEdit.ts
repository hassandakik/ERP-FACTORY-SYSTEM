import type { Request, Response, NextFunction } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { requireActionAccess } from "../../lib/permissionMiddleware";
import { requireNonPOS } from "../../auth";
import { assertCurrentVoucherVersion } from "../../services/accounting/voucher/assertEditVersion";
import { beginDraftRevision } from "../../services/immutable-stock-transfer-revision-lifecycle/approveImmutableStockTransferRevision";
import { writeChargeLifecycleState } from "../../services/inventory/stockTransferChargeLifecycleState";
import { saveStockTransferLifecycleTx, type SaveStockTransferLifecycleInput } from "../../services/stock-transfer-lifecycle/stockTransferLifecycle";
import { readVoucherAuditState, writeVoucherAuditTx } from "../../services/helpers/voucherAuditTrail";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";

const authorize = requireActionAccess("act_transfer_stock");

// Dispatch only. The transaction checks eligibility again under lock.
export async function authorizeDraftEdit(req: Request, res: Response, next: NextFunction) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return next();
    const draft = await db.execute(sql`
      SELECT 1 FROM stock_transfer_vouchers s JOIN vouchers v ON v.id=s.voucher_id
      WHERE s.id=${Number(req.params.id)} AND v.company_id=${companyId}
        AND s.charge_lifecycle->>'status'='draft'
    `);
    if (!draft.rows.length) return next();
    return requireNonPOS(req, res, (err?: unknown) => {
      if (err) return next(err);
      return authorize(req, res, (failure?: unknown) => {
        if (failure) return next(failure);
        res.locals.chargedDraft = true;
        next();
      });
    });
  } catch (error) {
    return next(error);
  }
}

export class DraftEditConflict extends Error {}

export async function saveChargedDraft(req: Request, input: SaveStockTransferLifecycleInput) {
  const { companyId, transferId, destinationLocationId, versionCheck } = input;
  const userId = req.user?.id ?? req.session.userId;
  if (!userId || !versionCheck?.expectedVersion || isPhase9LanPrimary() || pcLocalEntryMode()) {
    throw new DraftEditConflict("Use a versioned online edit for a charged transfer.");
  }
  return db.transaction(async (tx) => {
    const locked = await tx.execute(sql`
      SELECT v.id FROM stock_transfer_vouchers s JOIN vouchers v ON v.id=s.voucher_id
      WHERE s.id=${transferId} AND v.company_id=${companyId} AND v.deleted_at IS NULL
        AND v.voucher_type='Stock Transfer' AND v.optional AND s.inventory_applied IS FALSE
        AND s.destination_location_id=${destinationLocationId}
        AND s.charge_lifecycle->>'status'='draft'
        AND s.charge_voucher_id IS NULL AND s.charge_posting IS NULL
      FOR UPDATE OF s,v
    `);
    const voucherId = Number(locked.rows[0]?.id);
    if (!voucherId) throw new DraftEditConflict("Check draft status and destination before saving.");
    await assertCurrentVoucherVersion(tx, { id: voucherId, companyId }, versionCheck);
    const pending = await tx.execute(sql`
      SELECT id FROM stock_transfer_revisions WHERE transfer_id=${transferId} AND status='pending'
      LIMIT 1 FOR UPDATE
    `);
    if (pending.rows.length) throw new DraftEditConflict("Review pending revisions before editing this draft.");
    const previousItems = await tx.execute(sql`
      SELECT * FROM stock_transfer_items WHERE transfer_id=${transferId} ORDER BY id
    `);
    const before = await readVoucherAuditState(tx, voucherId);
    const draft = await beginDraftRevision(tx, transferId, voucherId, companyId);
    if (!draft) throw new DraftEditConflict("Draft charges changed.");
    // The digest includes charge_lifecycle. It was checked above, before entering finalizing.
    const saved = await saveStockTransferLifecycleTx(tx, { ...input, versionCheck: undefined });
    if (saved.inventoryApplied || !saved.optional || saved.voucherId !== voucherId) {
      throw new DraftEditConflict("Transfer is no longer an optional draft.");
    }
    await writeChargeLifecycleState(tx,
      { companyId, transferId, userId: String(userId), action: "edit-transfer-draft" },
      { ...draft, revision: draft.revision + 1 });
    const after = await readVoucherAuditState(tx, voucherId);
    await writeVoucherAuditTx(tx, {
      actor: { userId: String(userId), username: req.session.username, companyId },
      action: "update", voucherId, before, after,
      extra: { transferItems: { old: previousItems.rows, new: saved.items } },
    });
    return saved;
  });
}
