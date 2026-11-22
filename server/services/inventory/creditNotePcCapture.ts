/**
 * Full offline mode (Phase D4): a Credit or Debit Note created on a PC in entry
 * mode is recorded for the cloud as `credit-note.create.v1` in the note's own
 * transaction, with the PC's id for its voucher. A note the cloud could not
 * replay is refused and rolls back. Anywhere else this does nothing.
 */
import { randomUUID } from "node:crypto";
import type { Voucher } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpHandlers";
import { toInventoryDecimal } from "../../lib/inventoryMath";
import { capturePcLocalEnvelopeTx, isPcLocalId, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { phase9CreditNoteCreateEnvelope, phase9CreditNoteEditEnvelope } from "../../edge/phase9CreditNoteEnvelope.mjs";
import { phase9VoucherSnapshotTx } from "../../edge/phase9PaymentSnapshot";

const decimal = (value: unknown) => toInventoryDecimal(value as string).toFixed();
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

/** The note's inputs in the evidence's canonical form (the route's body, as entered). */
function noteInputs(body: Record<string, unknown>) {
  return {
    cashAccountId: Number(body.cashAccountId),
    cashAccountType: body.cashAccountType === "bank" ? ("bank" as const) : ("ledger" as const),
    description: text(body.description),
    currency: text(body.currency)?.toUpperCase() ?? null,
    exchangeRate: body.exchangeRate == null || body.exchangeRate === "" ? null : decimal(body.exchangeRate),
    items: ((body.items ?? []) as Array<Record<string, unknown>>).map((item) => ({
      stockItemId: Number(item.stockItemId),
      locationId: Number(item.locationId),
      quantity: decimal(item.quantity),
      refundRate: decimal(item.refundRate),
      inventoryCost: decimal(item.inventoryCost),
      originalCurrencyRate: item.originalCurrencyRate == null ? null : decimal(item.originalCurrencyRate),
    })),
  };
}

export async function capturePcCreditNoteCreateTx(
  tx: DbTransaction,
  created: Voucher,
  input: unknown,
  actor: { userId: string; username: string }
): Promise<void> {
  if (!pcLocalEntryMode()) return;
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  let envelope;
  try {
    envelope = phase9CreditNoteCreateEnvelope({
      requestId: randomUUID(),
      companyId: created.companyId,
      actorUserId: actor.userId,
      actorUsername: actor.username,
      localVoucherId: created.id,
      note: {
        noteType: body.noteType as "Credit Note" | "Debit Note",
        voucherDate: String(body.voucherDate).slice(0, 10),
        ...noteInputs(body),
      },
    });
  } catch {
    throw new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.localVoucherId);
}

/** Phase D4b: the note's digest before an edit, on a PC in entry mode; null elsewhere or for no such note. */
export function pcCreditNoteEditSnapshotTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number
): Promise<string | null> {
  if (!pcLocalEntryMode()) return Promise.resolve(null);
  return phase9VoucherSnapshotTx(tx, companyId, voucherId, ["Credit Note", "Debit Note"]);
}

/** Phase D4b: a note edited on a PC in entry mode, recorded as `credit-note.edit.v1` in the edit's transaction. */
export async function capturePcCreditNoteEditTx(
  tx: DbTransaction,
  edit: {
    companyId: number;
    voucherId: number;
    beforeSha256: string | null;
    input: unknown;
    actor: { userId: string; username: string };
  }
): Promise<void> {
  if (!pcLocalEntryMode()) return;
  const body = (edit.input && typeof edit.input === "object" ? edit.input : {}) as Record<string, unknown>;
  const notSupported = new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
  // No such note to take a digest of: the cloud could not replay the edit.
  if (edit.beforeSha256 === null) throw notSupported;
  const beforeSha256 = edit.beforeSha256;
  let envelope;
  try {
    envelope = phase9CreditNoteEditEnvelope({
      requestId: randomUUID(),
      companyId: edit.companyId,
      actorUserId: edit.actor.userId,
      actorUsername: edit.actor.username,
      localVoucherId: edit.voucherId,
      voucherRef: isPcLocalId(edit.voucherId)
        ? { origin: "lan", localVoucherId: edit.voucherId }
        : { origin: "cloud", voucherId: edit.voucherId },
      beforeSha256,
      edit: { voucherDate: body.voucherDate ? String(body.voucherDate).slice(0, 10) : null, ...noteInputs(body) },
    });
  } catch {
    throw new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.localVoucherId);
}
