/**
 * Full offline mode (Phase D1b, owner decision 2026-11-21): a container
 * Purchase voucher edited on a PC in entry mode is recorded for the cloud as
 * `voucher.purchase-edit.v1` in the edit's own transaction, with the SHA-256
 * of the voucher and its purchase order as the PC saw them just before. A
 * purchase made on this PC, or an edit the cloud could not replay, is refused.
 * Anywhere else this does nothing.
 */
import { businessToday } from "../../lib/dateUtils";
import { randomUUID } from "node:crypto";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { toMoney } from "../../lib/money";
import { capturePcLocalEnvelopeTx, isPcLocalId, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { phase9PurchaseSnapshotTx } from "../../edge/purchaseSnapshot";
import { phase9PurchaseEditEnvelope } from "../../edge/purchaseEditEnvelope.mjs";

const notSupported = () => new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");

/** The voucher and order digest before the edit, on a PC in entry mode; null elsewhere. */
export async function pcPurchaseEditSnapshotTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number
): Promise<string | null> {
  if (!pcLocalEntryMode()) return null;
  if (isPcLocalId(voucherId)) throw notSupported();
  const digest = await phase9PurchaseSnapshotTx(tx, companyId, voucherId);
  if (!digest) throw notSupported();
  return digest;
}

export async function capturePcPurchaseEditTx(
  tx: DbTransaction,
  edit: {
    companyId: number;
    voucherId: number;
    beforeSha256: string | null;
    body: { voucherDate: unknown; description: unknown; items: Array<Record<string, unknown>> };
    actor: { userId: string; username: string };
  }
): Promise<void> {
  if (edit.beforeSha256 === null) return;
  let envelope;
  try {
    envelope = phase9PurchaseEditEnvelope({
      requestId: randomUUID(),
      companyId: edit.companyId,
      actorUserId: edit.actor.userId,
      actorUsername: edit.actor.username,
      voucherId: edit.voucherId,
      beforeSha256: edit.beforeSha256,
      editedOn: businessToday(),
      purchase: {
        voucherDate: edit.body.voucherDate === undefined ? null : String(edit.body.voucherDate).slice(0, 10),
        description: edit.body.description === undefined ? null : String(edit.body.description ?? ""),
        items: edit.body.items.map((item) => ({
          stockItemId: Number(item.stockItemId) > 0 ? Number(item.stockItemId) : null,
          itemName: String(item.itemName ?? ""),
          quantity: toMoney(String(item.quantity ?? "0")).toFixed(),
          rate: toMoney(String(item.rate ?? "0")).toFixed(),
        })),
      },
    });
  } catch {
    throw notSupported();
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.voucherId);
}
