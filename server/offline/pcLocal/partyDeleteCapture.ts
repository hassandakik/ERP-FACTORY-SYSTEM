/**
 * Full offline mode (Phase D3): a customer or supplier removed on a PC in entry
 * mode is recorded for the cloud (`customer.delete.v1` / `supplier.delete.v1`)
 * in the delete's own transaction, with the SHA-256 of the record and its
 * posted activity as the PC saw them just before
 * (server/edge/phase9PartySnapshot.ts). Anywhere else this does nothing.
 */
import { randomUUID } from "node:crypto";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { capturePcLocalEnvelopeTx, pcLocalEntryMode } from "./pcCapture";
import { phase9PartySnapshotTx, type PartyKind } from "../../edge/phase9PartySnapshot";
import { phase9CustomerDeleteEnvelope, phase9SupplierDeleteEnvelope } from "../../edge/phase9PartyDeleteEnvelope.mjs";

const notSupported = () => new HttpError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");

/** The record's digest before the delete, on a PC in entry mode; null elsewhere. */
export async function pcPartyDeleteSnapshotTx(
  tx: DbTransaction,
  kind: PartyKind,
  companyId: number,
  id: number
): Promise<string | null> {
  if (!pcLocalEntryMode()) return null;
  const digest = await phase9PartySnapshotTx(tx, kind, companyId, id);
  if (!digest) throw notSupported();
  return digest;
}

export async function capturePcPartyDeleteTx(
  tx: DbTransaction,
  kind: PartyKind,
  removal: { companyId: number; id: number; beforeSha256: string | null; actor: { userId: string; username: string } }
): Promise<void> {
  if (removal.beforeSha256 === null) return;
  const base = {
    requestId: randomUUID(),
    companyId: removal.companyId,
    actorUserId: removal.actor.userId,
    actorUsername: removal.actor.username,
    beforeSha256: removal.beforeSha256,
  };
  let envelope;
  try {
    envelope =
      kind === "customer"
        ? phase9CustomerDeleteEnvelope({ ...base, customerId: removal.id })
        : phase9SupplierDeleteEnvelope({ ...base, supplierId: removal.id });
  } catch {
    throw notSupported();
  }
  await capturePcLocalEnvelopeTx(tx, envelope, removal.id);
}
