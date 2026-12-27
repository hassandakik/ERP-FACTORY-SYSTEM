import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { factoryBales, locations } from "@shared/schema";
import { factoryTransferRef } from "@shared/factoryRefStockTransfer";
import type { FactoryBaleStockActionInput, FactoryBaleStockActionResult } from "@shared/factoryLostBales";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { lockPriorityScanQueueTx } from "./bales/baleStatusWriteGuards";
import { writeAuditEvent } from "../audit/auditService";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { committedFactoryBaleIds } from "./shared/factoryBaleCommitments";
import { transitionFactoryBalesTx } from "./factoryStockState";
import { postFactoryRefTransfer } from "./factoryRefStockTransfer";
import {
  type Actor,
  STOCK_ACTION,
  actionReceipt,
  assertReplayInput,
  previousReceipt,
} from "./factoryBaleActionReceipts";

/** Lock the bale and both locations; refuse when the bale changed, is committed, or a location is not active. */
async function lockMovableBaleTx(tx: DbTransaction, companyId: number, input: FactoryBaleStockActionInput) {
  const [bale] = await tx
    .select()
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, input.baleId)))
    .for("update");
  if (
    !bale ||
    bale.deletedAt ||
    bale.status !== input.expectedStatus ||
    factoryTransferRef(bale.referenceNumber) !== factoryTransferRef(input.reference) ||
    bale.erpLocationId !== input.sourceLocationId ||
    bale.quantity !== 1
  ) {
    throw new HttpError(409, "This bale changed or is unavailable. Look it up again.");
  }
  if ((await committedFactoryBaleIds(tx, companyId, [bale.id])).has(bale.id)) {
    throw new HttpError(409, "Release the bale's loading, dispatch or plan commitment first.");
  }
  const owned = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.active, true),
        isNull(locations.deletedAt),
        inArray(locations.id, [...new Set([input.sourceLocationId, input.destinationLocationId])])
      )
    )
    .orderBy(asc(locations.id))
    .for("share");
  if (owned.length !== new Set([input.sourceLocationId, input.destinationLocationId]).size) {
    throw new HttpError(400, "Both locations must be active in this factory.");
  }
  return bale;
}

async function assertBaleArrivedTx(
  tx: DbTransaction,
  companyId: number,
  baleId: number,
  destinationLocationId: number
) {
  const [current] = await tx
    .select({ locationId: factoryBales.erpLocationId, status: factoryBales.status })
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, baleId)));
  if (current?.locationId !== destinationLocationId || current.status !== "IN_STOCK") {
    throw new HttpError(409, "The transfer did not update the bale location. Nothing changed.");
  }
}

interface StockActionAudit {
  companyId: number;
  input: FactoryBaleStockActionInput;
  actor: Actor;
  bale: { id: number; status: string; referenceNumber: string };
  actionId: string;
  fingerprint: Record<string, unknown>;
  reason: string;
  result: FactoryBaleStockActionResult;
}

/** Record the bale's change and the receipt that answers a repeated request. */
async function writeStockActionAuditsTx(tx: DbTransaction, audit: StockActionAudit) {
  const { companyId, input, actor, bale, actionId, fingerprint, reason, result } = audit;
  await writeAuditEvent(
    {
      ...actor,
      companyId,
      action: bale.status === "LOST" ? "restore" : "transfer",
      tableName: "factory_bales",
      recordId: bale.id,
      recordIdentifier: bale.referenceNumber,
      reason,
      changes: {
        status: { old: bale.status, new: "IN_STOCK" },
        erpLocationId: { old: input.sourceLocationId, new: input.destinationLocationId },
        ...(result.transferNumber ? { transferVoucher: { new: result.transferNumber } } : {}),
      },
    },
    tx
  );
  await writeAuditEvent(
    {
      ...actor,
      companyId,
      action: "create",
      tableName: STOCK_ACTION,
      recordIdentifier: actionId,
      changes: { input: { new: fingerprint }, receipt: { new: result } },
      reason,
    },
    tx
  );
}

/** Restore a lost bale and optionally transfer its existing mirror quantity in
 * the SAME transaction, or move an ordinary in-stock bale from lookup. */
export async function applyFactoryBaleStockActionTx(
  tx: DbTransaction,
  companyId: number,
  input: FactoryBaleStockActionInput,
  actor: Actor
): Promise<FactoryBaleStockActionResult> {
  await assertTransactionCompanyScope(tx, companyId);
  await lockPriorityScanQueueTx(tx, companyId);
  const actionId = "BSA-" + input.requestId;
  const notes = input.notes ?? "";
  const fingerprint = {
    baleId: input.baleId,
    reference: factoryTransferRef(input.reference),
    expectedStatus: input.expectedStatus,
    sourceLocationId: input.sourceLocationId,
    destinationLocationId: input.destinationLocationId,
    notes,
  };
  const existing = await previousReceipt(tx, companyId, STOCK_ACTION, actionId);
  if (existing) {
    assertReplayInput(existing.input?.new, fingerprint);
    return actionReceipt.parse(existing.receipt?.new);
  }
  const bale = await lockMovableBaleTx(tx, companyId, input);
  const recover = bale.status === "LOST";
  const move = input.sourceLocationId !== input.destinationLocationId;
  const reason = validateRecoveryRequest(recover, move, notes);
  if (recover) {
    const updated = await transitionFactoryBalesTx(tx, {
      companyId,
      baleIds: [bale.id],
      fromStatuses: ["LOST"],
      toStatus: "IN_STOCK",
      activeOnly: true,
    });
    if (!updated.length) throw new HttpError(409, "Bale changed concurrently.");
  }
  const transfer = move
    ? await postFactoryRefTransfer(
        tx,
        companyId,
        {
          expectedCompanyId: companyId,
          sourceLocationId: input.sourceLocationId,
          destinationLocationId: input.destinationLocationId,
          references: [bale.referenceNumber],
          notes: reason,
          requestId: input.requestId,
        },
        actor
      )
    : undefined;
  await assertBaleArrivedTx(tx, companyId, bale.id, input.destinationLocationId);
  const result: FactoryBaleStockActionResult = {
    reference: bale.referenceNumber,
    status: "IN_STOCK",
    locationId: input.destinationLocationId,
    transferNumber: transfer?.voucherNumber,
  };
  await writeStockActionAuditsTx(tx, {
    companyId,
    input,
    actor,
    bale,
    actionId,
    fingerprint,
    reason,
    result,
  });
  return result;
}

function validateRecoveryRequest(recover: boolean, move: boolean, notes: string) {
  if (!recover && !move) throw new HttpError(400, "Choose a different destination.");
  const reason = notes || (recover ? "Lost bale physically recovered" : "Moved from Barcode Lookup");
  return reason;
}
