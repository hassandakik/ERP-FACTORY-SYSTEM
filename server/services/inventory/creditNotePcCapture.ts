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
import { capturePcLocalEnvelopeTx, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { phase9CreditNoteCreateEnvelope } from "../../edge/phase9CreditNoteEnvelope.mjs";

const decimal = (value: unknown) => toInventoryDecimal(value as string).toFixed();
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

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
        cashAccountId: Number(body.cashAccountId),
        cashAccountType: body.cashAccountType === "bank" ? "bank" : "ledger",
        description: text(body.description),
        currency: text(body.currency)?.toUpperCase() ?? null,
        exchangeRate: body.exchangeRate == null || body.exchangeRate === "" ? null : decimal(body.exchangeRate),
        items: (body.items as Array<Record<string, unknown>>).map((item) => ({
          stockItemId: Number(item.stockItemId),
          locationId: Number(item.locationId),
          quantity: decimal(item.quantity),
          refundRate: decimal(item.refundRate),
          inventoryCost: decimal(item.inventoryCost),
          originalCurrencyRate: item.originalCurrencyRate == null ? null : decimal(item.originalCurrencyRate),
        })),
      },
    });
  } catch {
    throw new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.localVoucherId);
}
