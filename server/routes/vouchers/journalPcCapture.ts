/**
 * Full offline mode (Phase D1): a posted Journal edited on a PC in entry mode
 * is recorded for the cloud as `voucher.journal-edit.v1` in the edit's own
 * transaction, with the SHA-256 of the voucher as the PC saw it just before
 * (the same digest the cloud checks: server/edge/phase9PaymentSnapshot.ts).
 * A journal with an intercompany counterpart is not edited offline; nor is an
 * edit the cloud could not replay. Anywhere else this does nothing.
 */
import { randomUUID } from "node:crypto";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { toMoney } from "../../lib/money";
import { capturePcLocalEnvelopeTx, isPcLocalId, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { phase9VoucherSnapshotTx } from "../../edge/phase9PaymentSnapshot";
import { phase9JournalEditEnvelope, type Phase9JournalEntry } from "../../edge/phase9JournalEnvelope.mjs";

const notSupported = () => new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");

/** The voucher's digest before the edit, on a PC in entry mode; null elsewhere. */
export async function pcJournalEditSnapshotTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  counterpart: unknown
): Promise<string | null> {
  if (!pcLocalEntryMode()) return null;
  if (counterpart) throw notSupported();
  const digest = await phase9VoucherSnapshotTx(tx, companyId, voucherId, ["Journal"]);
  if (!digest) throw notSupported();
  return digest;
}

interface JournalEditBody {
  voucherDate: unknown;
  entries: Array<Record<string, unknown>>;
  notes: unknown;
  currency: unknown;
  exchangeRate: unknown;
  effectiveDate: unknown;
}

const day = (value: unknown) => (value ? String(value).slice(0, 10) : null);
const textOrNull = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

export async function capturePcJournalEditTx(
  tx: DbTransaction,
  edit: {
    companyId: number;
    voucherId: number;
    beforeSha256: string | null;
    body: JournalEditBody;
    actor: { userId: string; username: string };
  }
): Promise<void> {
  if (edit.beforeSha256 === null) return;
  const currency = String(edit.body.currency || "USD").toUpperCase();
  let envelope;
  try {
    envelope = phase9JournalEditEnvelope({
      requestId: randomUUID(),
      companyId: edit.companyId,
      actorUserId: edit.actor.userId,
      actorUsername: edit.actor.username,
      localVoucherId: edit.voucherId,
      voucherRef: isPcLocalId(edit.voucherId)
        ? { origin: "lan", localVoucherId: edit.voucherId }
        : { origin: "cloud", voucherId: edit.voucherId },
      beforeSha256: edit.beforeSha256,
      journal: {
        voucherDate: String(day(edit.body.voucherDate)),
        entries: edit.body.entries.map((entry) => ({
          type: entry.type as Phase9JournalEntry["type"],
          accountType: entry.accountType as Phase9JournalEntry["accountType"],
          accountId: Number(entry.accountId),
          amount: toMoney(String(entry.amount ?? "0")).toFixed(),
          narration: textOrNull(entry.narration),
        })),
        notes: textOrNull(edit.body.notes),
        optional: false,
        currency,
        exchangeRate:
          currency === "USD" || edit.body.exchangeRate == null || edit.body.exchangeRate === ""
            ? null
            : toMoney(String(edit.body.exchangeRate)).toFixed(),
        effectiveDate: day(edit.body.effectiveDate),
      },
    });
  } catch {
    throw notSupported();
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.localVoucherId);
}
