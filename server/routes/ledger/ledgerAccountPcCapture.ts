/**
 * Full offline mode (Phase C4): a ledger account created on a PC in entry mode
 * is recorded for the cloud as `ledger_account.create.v1` in the account's own
 * transaction. The cloud holds every such account for an Admin or Developer
 * (owner decision 2026-11-21). An account the cloud could not replay (a parent
 * made on this PC, a foreign-currency opening) is refused and rolls back.
 * Anywhere else this does nothing.
 */
import { randomUUID } from "node:crypto";
import type { LedgerAccount } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpHandlers";
import { capturePcLocalEnvelopeTx, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { phase9LedgerAccountCreateEnvelope } from "../../edge/phase9LedgerAccountEnvelope.mjs";
import type { LedgerAccountActor } from "./ledgerAccountCreate";

export async function capturePcLedgerAccountCreateTx(
  tx: DbTransaction,
  created: LedgerAccount,
  actor: LedgerAccountActor
): Promise<void> {
  if (!pcLocalEntryMode()) return;
  const notSupported = new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
  if (
    created.openingBalanceNativeAmount != null ||
    created.openingBalanceCurrency != null ||
    created.openingBalanceHistoricalRate != null ||
    created.openingBalanceBaseAmount != null
  ) {
    throw notSupported;
  }
  let envelope;
  try {
    envelope = phase9LedgerAccountCreateEnvelope({
      requestId: randomUUID(),
      companyId: created.companyId,
      actorUserId: actor.userId,
      actorUsername: actor.username,
      businessDate: new Date().toISOString().slice(0, 10),
      localLedgerAccountId: created.id,
      account: {
        name: created.name,
        code: created.code,
        accountType: created.accountType,
        subType: created.subType && created.subType.trim() ? created.subType : null,
        parentId: created.parentId ?? null,
        openingBalance: String(created.openingBalance ?? "0"),
        openingBalanceSide:
          created.openingBalanceSide === "Dr" || created.openingBalanceSide === "Cr"
            ? created.openingBalanceSide
            : null,
      },
    });
  } catch {
    throw notSupported;
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.localLedgerAccountId);
}
