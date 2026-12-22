import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { containers, intercompanyRelationshipPolicies } from "@shared/schema";
import type { DbTransaction } from "../../db";
import type { Trade } from "../intercompany/tradeSyncLoadTradeTx";
import type { LinkedReceiptReversalRequest } from "hmd-system-connector/inventory";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { loadLinkedPeriodicSuspensionPlanTx } from "../intercompany/loadLinkedPeriodicSuspensionPlanTx";
import { loadLinkedReceiptCorrectionJournalsTx } from "../intercompany/loadLinkedReceiptCorrectionJournalsTx";
import { reversePeriodicLinkedReceiptTx, verifyReversalTx } from "../intercompany/reversePeriodicLinkedReceiptTx";

export async function periodicCorrection(
  tx: DbTransaction,
  trade: Trade,
  actor: { employeeId: string },
  request: LinkedReceiptReversalRequest
) {
  const { sourceCompanyId, companyId, relationshipId, receiptId, input, state } = await verifiedReceipt(
    tx,
    trade,
    actor,
    request
  );
  const [container] = await tx
    .select({ containerNumber: containers.containerNumber })
    .from(containers)
    .where(and(eq(containers.id, state.containerId), eq(containers.companyId, sourceCompanyId)))
    .for("share");
  const [policy] = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(eq(intercompanyRelationshipPolicies.id, relationshipId))
    .for("share");
  if (!container || !policy) throw new Error("Missing trade evidence");
  const stock = await loadLinkedPeriodicSuspensionPlanTx(tx, input);
  const { receipt, documents } = await loadLinkedReceiptCorrectionJournalsTx(tx, input);
  if (
    !documents.length ||
    stock.locationId !== state.locationId ||
    stock.tradeId !== trade.id ||
    receipt.tradeId !== trade.id
  )
    throw new Error("Missing charge evidence");
  const effect = {
    status: "ready" as const,
    tradeId: trade.id,
    tradeVersion: trade.version,
    sourceCompanyId,
    destinationCompanyId: companyId,
    relationshipId,
    relationshipVersion: policy.version,
    containerId: state.containerId,
    containerNumber: container.containerNumber,
    receiptId,
    locationId: state.locationId,
    accountingBasis: "historical-periodic" as const,
    landedCost: receipt.landedCost,
    localChargeTotal: receipt.localChargeTotal,
    inventoryValue: new Decimal(receipt.landedCost).plus(receipt.localChargeTotal).toFixed(2),
    rows: stock.plan.map((x) => ({
      stockItemId: x.stockItemId,
      quantity: x.quantity,
      value: x.inventoryValue,
      originalMovementId: x.movementId,
      currentQuantity: x.before.quantity,
      currentValue: x.before.totalValue,
      afterQuantity: x.after.quantity,
      afterValue: x.after.totalValue,
    })),
    originalVouchers: documents.map((doc) => ({
      kind: "charges" as const,
      voucherId: doc.id,
      lines: doc.lines.map((line) => ({
        accountId: line.ledgerAccountId,
        side: new Decimal(line.debit).gt(0) ? ("debit" as const) : ("credit" as const),
        amount: new Decimal(line.debit).gt(0) ? line.debit : line.credit,
      })),
    })),
    reversalVouchers: [],
  };
  return {
    effect,
    proof: { day: input.businessDay, stock: stock.plan, documents },
    apply: () => reversePeriodicLinkedReceiptTx(tx, input),
  };
}

async function verifiedReceipt(
  tx: DbTransaction,
  trade: Trade,
  actor: { employeeId: string },
  request: LinkedReceiptReversalRequest
) {
  const { sourceCompanyId, destinationCompanyId: companyId, relationshipId } = trade;
  const { receiptId, periodicVersion } = request;
  if (
    !periodicVersion ||
    !request.confirmedLocalChargeCorrection ||
    !request.confirmedErroneousCharges ||
    !request.localChargeEvidence ||
    trade.version !== request.expectedVersion
  )
    throw new Error("Unconfirmed periodic receipt");
  const input = {
    companyId,
    receiptId,
    expectedVersion: periodicVersion,
    expectedPostingDate: request.postingDate,
    businessDay: await companyBusinessDate(companyId, tx),
    confirmedErroneousCharges: request.confirmedErroneousCharges,
    actor: { userId: actor.employeeId, reason: request.reason + " / " + request.localChargeEvidence },
  };
  if (input.actor.reason.length > 1000) throw new Error("Correction reason too long");
  const state = await verifyReversalTx(tx, input);
  if (!sameTrade(state, trade)) throw new Error("Receipt identity changed");

  return { sourceCompanyId, companyId, relationshipId, receiptId, input, state };
}
function sameTrade(state: Awaited<ReturnType<typeof verifyReversalTx>>, trade: Trade) {
  return (
    state.tradeId === trade.id &&
    state.sourceCompanyId === trade.sourceCompanyId &&
    state.relationshipId === trade.relationshipId &&
    state.containerId === trade.physicalContainerId
  );
}
