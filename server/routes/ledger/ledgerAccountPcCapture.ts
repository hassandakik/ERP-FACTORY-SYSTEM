/**
 * Full offline mode (Phase C4): a ledger account created on a PC in entry mode
 * is recorded for the cloud as `ledger_account.create.v1` in the account's own
 * transaction. The cloud holds every such account for an Admin or Developer
 * (owner decision 2026-11-21). An account the cloud could not replay (a parent
 * made on this PC, a foreign-currency opening) is refused and rolls back.
 * Anywhere else this does nothing.
 */
import { businessToday } from "../../lib/dateUtils";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { ledgerAccounts, type LedgerAccount } from "@shared/schema";
import { toMoney } from "../../lib/money";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpHandlers";
import { capturePcLocalEnvelopeTx, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import {
  phase9LedgerAccountCreateEnvelope,
  phase9LedgerAccountUpdateEnvelope,
} from "../../edge/ledgerAccountEnvelope.mjs";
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
      businessDate: businessToday(),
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

/** Phase D5: the account before an edit, on a PC in entry mode; null elsewhere. */
export async function pcLedgerAccountBeforeTx(
  tx: DbTransaction,
  companyId: number,
  accountId: number
): Promise<LedgerAccount | null> {
  if (!pcLocalEntryMode()) return null;
  const [row] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId)));
  return row ?? null;
}

const nullable = (value: string | null | undefined) => (value && value.trim() ? value : null);
const side = (value: string | null | undefined) => (value === "Dr" || value === "Cr" ? value : null);
/** The fields an offline edit carries, in the evidence's form. */
function editable(row: LedgerAccount) {
  return {
    name: row.name,
    code: row.code,
    accountType: row.accountType,
    subType: nullable(row.subType),
    parentId: row.parentId ?? null,
    openingBalance: toMoney(row.openingBalance ?? "0").toFixed(2),
    openingBalanceSide: side(row.openingBalanceSide),
    active: row.active !== false,
  };
}

/**
 * Phase D5: a ledger account edited on a PC in entry mode, recorded as
 * `ledger_account.update.v1` (each changed field, before and after) in the
 * edit's transaction. The cloud holds every such edit for review. A change of a
 * foreign-currency opening is refused and rolls back.
 */
export async function capturePcLedgerAccountUpdateTx(
  tx: DbTransaction,
  before: LedgerAccount | null,
  updated: LedgerAccount,
  actor: LedgerAccountActor
): Promise<void> {
  if (!pcLocalEntryMode()) return;
  const notSupported = new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");
  if (!before) throw notSupported;
  const fx = [
    "openingBalanceNativeAmount",
    "openingBalanceCurrency",
    "openingBalanceHistoricalRate",
    "openingBalanceBaseAmount",
  ] as const;
  if (fx.some((field) => String(before[field] ?? "") !== String(updated[field] ?? ""))) throw notSupported;
  const was = editable(before);
  const now = editable(updated);
  const changes = Object.fromEntries(
    (Object.keys(now) as Array<keyof typeof now>)
      .filter((field) => was[field] !== now[field])
      .map((field) => [field, { before: was[field], after: now[field] }])
  );
  if (!Object.keys(changes).length) return;
  let envelope;
  try {
    envelope = phase9LedgerAccountUpdateEnvelope({
      requestId: randomUUID(),
      companyId: updated.companyId,
      actorUserId: actor.userId,
      actorUsername: actor.username,
      businessDate: businessToday(),
      ledgerAccountId: updated.id,
      changes,
    });
  } catch {
    throw notSupported;
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.ledgerAccountId);
}
