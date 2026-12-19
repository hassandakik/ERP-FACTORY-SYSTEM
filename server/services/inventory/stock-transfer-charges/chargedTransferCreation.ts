import { and, eq, inArray } from "drizzle-orm";
import { isTransferBaleUnit } from "@shared/stockTransferBaleUnit";
import { stockItems, stockTransferItems, stockTransferVouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import type { createStockTransferTx } from "../createStockTransfer";
import {
  chargeJournalLines,
  normalizeStockTransferCharges,
  postStockTransferChargesTx,
} from "../stockTransferChargePosting";
import { stockChargeState, writeChargeLifecycleState } from "../stockTransferChargeLifecycleState";

type AuthorizedCharges = {
  actor: { companyId: number; userId: string };
  charges: ReturnType<typeof normalizeStockTransferCharges>;
  fingerprint: string;
  sourceLines: readonly { stockItemId: number }[];
  draft: boolean;
};

export async function assertChargedTransferBalesTx(tx: DbTransaction, companyId: number, data: AuthorizedCharges) {
  const itemIds = [...new Set(data.sourceLines.map((item) => item.stockItemId))];
  const rows = await tx
    .select({ uom: stockItems.uom })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, itemIds)))
    .for("share");
  if (rows.length !== itemIds.length || rows.some((row) => !row.uom || !isTransferBaleUnit(row.uom))) {
    throw new HttpError(400, "Additional charges may only be allocated across bales.");
  }
}

export async function applyChargedTransferPostingTx(
  tx: DbTransaction,
  created: Awaited<ReturnType<typeof createStockTransferTx>>,
  data: AuthorizedCharges | null,
  date: string,
  locationId: number
) {
  if (created.replayed) {
    const stored = created.transfer.chargePosting as { fingerprint?: string } | null;
    const lifecycle = stockChargeState(created.transfer.chargeLifecycle);
    if ((stored?.fingerprint ?? lifecycle?.createFingerprint ?? null) !== (data?.fingerprint ?? null)) {
      throw new HttpError(409, "This transfer request ID was already used for different charge details.");
    }
    return created;
  }
  if (!data) return created;
  if (data.draft) {
    await chargeJournalLines(tx, data.actor.companyId, data.charges);
    const state = { status: "draft" as const, revision: 1, charges: data.charges, createFingerprint: data.fingerprint };
    await writeChargeLifecycleState(
      tx,
      { ...data.actor, transferId: created.transfer.id, action: "save-draft" },
      state
    );
    return { ...created, transfer: { ...created.transfer, chargeLifecycle: state } };
  }

  const lines = await tx
    .select()
    .from(stockTransferItems)
    .where(eq(stockTransferItems.transferId, created.transfer.id));
  const items = lines.map((line) => {
    if (line.sourceLocationId == null || line.valueMoved == null) {
      throw new HttpError(409, "The exact source value for a transfer line was not recorded.");
    }
    return {
      stockItemId: line.stockItemId,
      sourceLocationId: line.sourceLocationId,
      quantity: line.quantity,
      valueMoved: line.valueMoved,
    };
  });
  const transfer = await postStockTransferChargesTx(tx, {
    companyId: data.actor.companyId,
    transferId: created.transfer.id,
    transferVoucherNumber: created.newVoucher.voucherNumber,
    date,
    locationId,
    actorUserId: data.actor.userId,
    charges: data.charges,
    fingerprint: data.fingerprint,
    items,
  });
  return { ...created, transfer, transferItems: lines };
}

/** Do not include charge accounts and amounts in an ordinary transfer response. */
export function publicStockTransferCreateHeader(transfer: typeof stockTransferVouchers.$inferSelect) {
  const { chargePosting: _privateDetails, chargeLifecycle, ...header } = transfer;
  const state = stockChargeState(chargeLifecycle);
  return { ...header, chargeLifecycleStatus: state?.status ?? null };
}
