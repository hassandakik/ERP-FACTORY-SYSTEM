// Extracted from ./correctLinkedReceipt.ts
import { and, eq } from "drizzle-orm";
import { setInventoryValuationTx } from "../inventory/inventory-balance-writes/inventoryBalanceWrites";
import { inventory } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { reverseInventoryByExactValue } from "../../inventoryHelper";
import { MoneyDecimal } from "../../lib/money";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { auditDigest, validCutoverDate } from "./payment-core/cutoverAuditCore";
import { verifyPristineLinkedReceiptStockTx } from "./verifyLinkedReceiptStock";
import { rejectEdit, type EditIdentity, validateRequestKey } from "./tradeSync";
import { validateLinkedReceiptInput, type ReceiveIntercompanyTradeInput } from "./loadReceivableLinkedTrade";
import { defined } from "@shared/defined";

export type CorrectLinkedReceiptInput = {
  tradeId: number;
  expectedVersion: number;
  receiptId: number;
  requestKey: string;
  action: "reverse" | "replace";
  postingDate: string;
  reason: string;
  confirmedLocalChargeCorrection: boolean;
  localChargeEvidence?: string;
  replacement?: Omit<
    ReceiveIntercompanyTradeInput,
    "tradeId" | "expectedVersion" | "requestKey" | "postingDate" | "reason"
  >;
};
type Proof = Awaited<ReturnType<typeof verifyPristineLinkedReceiptStockTx>>;
export const money = (value: string) => new MoneyDecimal(value);

function replacementInput(input: CorrectLinkedReceiptInput): ReceiveIntercompanyTradeInput | null {
  if (!input.replacement) return null;
  return {
    ...input.replacement,
    tradeId: input.tradeId,
    expectedVersion: input.expectedVersion,
    requestKey: "replace-" + auditDigest({ tradeId: input.tradeId, receiptId: input.receiptId, key: input.requestKey }),
    postingDate: input.postingDate,
    reason: input.reason,
  };
}
export function validate(input: CorrectLinkedReceiptInput) {
  validateRequestKey(input.requestKey);
  if (
    [input.tradeId, input.expectedVersion, input.receiptId].some((n) => !Number.isSafeInteger(n) || n <= 0) ||
    !validCutoverDate(input.postingDate) ||
    input.reason.trim().length < 3 ||
    input.reason.length > 1000 ||
    (input.localChargeEvidence?.length ?? 0) > 2000 ||
    !["reverse", "replace"].includes(input.action) ||
    (input.action === "replace") !== Boolean(input.replacement)
  )
    rejectEdit("A current receipt, correction date and reason are required", "IC_RECEIPT_CORRECTION_INPUT", 422);
  const replacement = replacementInput(input);
  if (replacement) validateLinkedReceiptInput(replacement);
  return replacement;
}

export async function reverseStockTx(tx: DbTransaction, proof: Proof, day: string, actor: EditIdentity) {
  const { receipt, items } = proof;
  const adapter = createDatabaseStockMovementAdapter();
  const movementIds: number[] = [];
  for (const row of items) {
    await removeReceiptValue(tx, proof, row);
    const movement = await postStockMovementTx(
      tx,
      {
        companyId: receipt.destinationCompanyId,
        stockItemId: row.stockItemId,
        kind: "reversal",
        fromLocationId: receipt.locationId,
        quantity: row.quantity,
        unitCost: money(row.valueMoved).div(row.quantity).toFixed(6),
        reversalOfMovementId: row.canonicalMovementId,
        occurredAt: day + "T12:00:00.000Z",
        // The locked inventory already matches the exact pre-receipt quantity and value.
        // Canonical movement history can omit opening stock. Allow the same
        // negative movement balance as a standard ERP offload reversal.
        allowNegativeStock: true,
        source: {
          sourceType: "intercompany-destination-receipt-reversal",
          sourceId: String(receipt.id),
          idempotencyKey: "ic-linked-receipt-reversal:" + receipt.id + ":" + row.stockItemId,
        },
        actor: { userId: actor.actorUserId, reason: "Exact linked offload compensation" },
      },
      adapter
    );
    if (
      movement.idempotent ||
      movement.movements.length !== 1 ||
      !money(movement.value).toDecimalPlaces(2).eq(row.valueMoved)
    )
      throw new Error("Canonical receipt compensation differs from verified stock evidence");
    movementIds.push(movement.movements[0].id);
  }
  return movementIds;
}

async function removeReceiptValue(tx: DbTransaction, proof: Proof, row: Proof["items"][number]) {
  const { receipt, images } = proof;
  const original = defined(images.get(row.stockItemId), `receipt stock image ${row.stockItemId}`);
  const removed = await reverseInventoryByExactValue(
    tx,
    receipt.locationId,
    row.stockItemId,
    Number(row.quantity),
    row.valueMoved,
    receipt.destinationCompanyId,
    "intercompany-destination-receipt-reversal",
    receipt.id
  );
  const scope = and(
    eq(inventory.companyId, receipt.destinationCompanyId),
    eq(inventory.locationId, receipt.locationId),
    eq(inventory.stockItemId, row.stockItemId)
  );
  const [remaining] = await tx.select().from(inventory).where(scope).for("update");
  const later = proof.sales.get(row.stockItemId);
  const expected = later ?? original.before;
  if (
    !removed ||
    !money(removed.valueDelta).eq(money(row.valueMoved).negated()) ||
    !remaining ||
    !money(remaining.quantity).eq(expected.quantity) ||
    !money(remaining.totalValue).eq(expected.totalValue)
  )
    throw new Error("Receipt compensation did not restore the exact pre-receipt quantity and value");
  // Restore the pre-receipt cost memory through the inventory service; quantity and value are verified above.
  await setInventoryValuationTx(tx, {
    companyId: receipt.destinationCompanyId,
    locationId: receipt.locationId,
    stockItemId: row.stockItemId,
    before: remaining,
    averageRate: later && money(remaining.quantity).gt(0) ? remaining.averageRate : original.before.costMemory,
    totalValue: remaining.totalValue,
  });
}
