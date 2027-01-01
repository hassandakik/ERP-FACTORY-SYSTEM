/**
 * Full offline mode (Phase D2): a posted voucher reversed on a PC in entry mode
 * ("reverse" or "exact") is recorded for the cloud as `voucher.reversal.v1` in
 * the reversal's own transaction, with the SHA-256 of the original as the PC
 * saw it just before (server/edge/paymentSnapshot.ts). A reversal the
 * cloud could not replay is refused. Anywhere else this does nothing.
 */
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { randomUUID } from "node:crypto";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { capturePcLocalEnvelopeTx, isPcLocalId, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { phase9AnyVoucherSnapshotTx } from "../../edge/paymentSnapshot";
import { phase9VoucherReversalEnvelope } from "../../edge/voucherReversalEnvelope.mjs";

const notSupported = () => new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");

/** The original's digest before the reversal, on a PC in entry mode; null elsewhere. */
export async function pcReversalSnapshotTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number
): Promise<string | null> {
  if (!pcLocalEntryMode()) return null;
  const digest = await phase9AnyVoucherSnapshotTx(tx, companyId, voucherId);
  if (!digest) throw notSupported();
  return digest;
}

export async function capturePcReversalTx(
  tx: DbTransaction,
  reversal: {
    companyId: number;
    originalVoucherId: number;
    reversalVoucherId: number;
    beforeSha256: string | null;
    mode: "reverse" | "exact";
    reversalDate: unknown;
    reason: unknown;
    description: unknown;
    actor: { userId: string; username: string };
  }
): Promise<void> {
  if (reversal.beforeSha256 === null) return;
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  let envelope;
  try {
    envelope = phase9VoucherReversalEnvelope({
      requestId: randomUUID(),
      companyId: reversal.companyId,
      actorUserId: reversal.actor.userId,
      actorUsername: reversal.actor.username,
      localVoucherId: reversal.reversalVoucherId,
      voucherRef: isPcLocalId(reversal.originalVoucherId)
        ? { origin: "lan", localVoucherId: reversal.originalVoucherId }
        : { origin: "cloud", voucherId: reversal.originalVoucherId },
      beforeSha256: reversal.beforeSha256,
      mode: reversal.mode,
      reversal: {
        // The day the PC reversed it when none was given (the live routes' default
        // is the day of the request), so the replay posts on the same date.
        reversalDate:
          typeof reversal.reversalDate === "string" && reversal.reversalDate
            ? reversal.reversalDate.slice(0, 10)
            : await companyBusinessDate(reversal.companyId, tx),
        reason: reversal.mode === "reverse" ? text(reversal.reason) : null,
        description: text(reversal.description),
      },
    });
  } catch {
    throw notSupported();
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.localVoucherId);
}
