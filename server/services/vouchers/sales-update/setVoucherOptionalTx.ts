/**
 * Makes a posted voucher optional, or an optional one posted again, on the
 * caller's transaction.
 *
 * The voucher is locked and its optional flag read inside the transaction, so a
 * second simultaneous request never restores or deducts the same stock twice
 * from an earlier, stale read. Suspending returns the stock at the exact value
 * the voucher moved; activating issues it again and records the new value. The
 * linked journals, closed POS shift totals and employee balances follow in the
 * same transaction, and the change is audited with the full voucher snapshot.
 */
import { eq } from "drizzle-orm";
import { vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertVoucherEditableTx } from "../../accounting/voucherCorrection";
import { syncEmployeeBalancesFromEntries } from "../../helpers/employeeHelpers";
import { readVoucherAuditState, writeVoucherAuditTx } from "../../helpers/voucherAuditTrail";
import { nextOptionalToggleRevision } from "../../inventory/canonicalSourceRevision";
import { assertPosOptionalSettlementSafeTx } from "../../pos/posOptionalSafety";
import { assertOptionalVoucherActivationTx } from "./assertOptionalVoucherActivationTx";
import {
  postOptionalToggleResidualTx,
  toggleVoucherStockTx,
  voucherInventoryLedgerTx,
  type OptionalToggleVoucher,
} from "./optionalStockToggle";
import { syncOptionalVoucherTx } from "./syncOptionalVoucherTx";

export interface VoucherOptionalChange {
  voucherId: number;
  companyId: number;
  optional: boolean;
  actor: { userId?: string; username?: string };
  /** Why the voucher changed, for the audit log; the request's own reason when absent. */
  reason?: string;
  /**
   * Set by a caller that retires and posts again the sale's linked settlements
   * itself, on this transaction. Without it such a sale is refused.
   */
  settlementsHandledByCaller?: boolean;
}

type LockedVoucher = Awaited<ReturnType<typeof assertVoucherEditableTx>>["voucher"];

function toggleVoucherOf(voucher: LockedVoucher): OptionalToggleVoucher {
  return {
    id: voucher.id,
    companyId: voucher.companyId,
    voucherNumber: voucher.voucherNumber,
    voucherDate: String(voucher.voucherDate),
    voucherType: voucher.voucherType,
    locationId: voucher.locationId,
  };
}

/** Moves the voucher's stock for the change and returns what the ledger must still follow. */
async function moveVoucherStockTx(tx: DbTransaction, change: VoucherOptionalChange, voucher: OptionalToggleVoucher) {
  const evidenceRevision = await nextOptionalToggleRevision(tx, change.companyId, change.voucherId);
  const deltas = await toggleVoucherStockTx(tx, {
    voucher,
    willBeOptional: change.optional,
    evidenceRevision,
    occurredAt: new Date().toISOString(),
    evidenceActor: {
      userId: change.actor.userId,
      username: change.actor.username,
      reason: `${change.optional ? "Suspend" : "Activate"} voucher ${voucher.voucherNumber}`,
    },
  });
  return { evidenceRevision, deltas };
}

/** Returns false when the voucher already has the requested state, leaving it untouched. */
export async function setVoucherOptionalTx(tx: DbTransaction, change: VoucherOptionalChange): Promise<boolean> {
  const { voucherId, companyId, optional, actor } = change;
  const { voucher: locked, before } = await assertVoucherEditableTx(tx, voucherId, { companyId });
  const wasOptional = locked.optional;
  if (wasOptional === optional) return false;
  if (!change.settlementsHandledByCaller) await assertPosOptionalSettlementSafeTx(tx, locked);

  // Re-check balanced lines while the voucher is locked, not against an
  // earlier snapshot. A failed activation changes no inventory.
  if (!optional) await assertOptionalVoucherActivationTx(tx, locked);

  const toggleVoucher = toggleVoucherOf(locked);
  const ledgerBefore = await voucherInventoryLedgerTx(tx, toggleVoucher);
  const { evidenceRevision, deltas } = await moveVoucherStockTx(tx, change, toggleVoucher);

  // The flag changes inside the same stock and accounting transaction.
  await tx.update(vouchers).set({ optional }).where(eq(vouchers.id, voucherId));
  await syncOptionalVoucherTx(tx, locked, companyId, voucherId);
  await postOptionalToggleResidualTx(tx, {
    voucher: toggleVoucher,
    evidenceRevision,
    deltas,
    ledgerBefore,
    actor: actor.userId ? { userId: actor.userId, username: actor.username || "unknown" } : null,
  });

  // Wave 12: employee balances move in this transaction, and the change is
  // audited with the full voucher snapshot before it commits.
  await syncEmployeeBalancesFromEntries(before.entries, companyId, optional, tx);
  await writeVoucherAuditTx(tx, {
    actor: { userId: actor.userId, username: actor.username, companyId },
    action: "update",
    voucherId,
    before,
    after: await readVoucherAuditState(tx, voucherId),
    extra: { optional: { old: wasOptional, new: optional }, correctionPolicy: { new: "open-period-edit" } },
    reason: change.reason,
  });
  return true;
}
