// Extracted from ./receipt.ts
import { createHash } from "node:crypto";
import { normalizeLinkedLocalCharges,type LinkedLocalCharge } from "./receipt/linkedReceiptLocalCharges";
import { requireReceivingPairPermission } from "./receivingAccess";
import { assertTradeAccess, postingDay, rejectEdit, type EditIdentity, validateRequestKey } from "./tradeSync";

export type ReceiveIntercompanyTradeInput = {
  tradeId: number;
  expectedVersion: number;
  requestKey: string;
  postingDate: string;
  locationId: number;
  inventoryAccountId: number;
  arrivalEvidence: string;
  reason: string;
  confirmPhysicalArrival: boolean;
  confirmNoAdditionalUnpostedCharges: boolean;
  localCharges?: LinkedLocalCharge[];
  /** Explicit receiving-ERP approval of the existing shortage settlement policy. */
  allowStockVariance?: boolean;
};

export function receiptFingerprint(input: ReceiveIntercompanyTradeInput) {
  const charges=normalizeLinkedLocalCharges(input.localCharges);
  return createHash("sha256")
    .update(
      JSON.stringify({
        tradeId: input.tradeId,
        expectedVersion: input.expectedVersion,
        requestKey: input.requestKey,
        postingDate: input.postingDate,
        locationId: input.locationId,
        inventoryAccountId: input.inventoryAccountId,
        arrivalEvidence: input.arrivalEvidence.trim(),
        reason: input.reason.trim(),
        confirmPhysicalArrival: input.confirmPhysicalArrival,
        confirmNoAdditionalUnpostedCharges: input.confirmNoAdditionalUnpostedCharges,
        ...(charges.length?{localCharges:charges}:{}),
        ...(input.allowStockVariance === true ? { allowStockVariance: true } : {}),
      })
    )
    .digest("hex");
}

export function validateLinkedReceiptInput(input:ReceiveIntercompanyTradeInput){
  postingDay(input.postingDate);
  validateRequestKey(input.requestKey);
  normalizeLinkedLocalCharges(input.localCharges);
  if (input.allowStockVariance !== undefined && typeof input.allowStockVariance !== "boolean") {
    rejectEdit("Invalid stock variance confirmation", "IC_RECEIPT_INPUT", 422);
  }
  if (
    !Number.isSafeInteger(input.tradeId) ||
    input.tradeId < 1 ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 1 ||
    !Number.isSafeInteger(input.locationId) ||
    input.locationId < 1 ||
    !Number.isSafeInteger(input.inventoryAccountId) ||
    input.inventoryAccountId < 1 ||
    !input.confirmPhysicalArrival ||
    !input.confirmNoAdditionalUnpostedCharges ||
    !input.arrivalEvidence?.trim() ||
    input.arrivalEvidence.trim().length < 8 ||
    input.arrivalEvidence.length > 2000 ||
    !input.reason?.trim() ||
    input.reason.trim().length < 3 ||
    input.reason.length > 1000
  ) {
    rejectEdit(
      "A confirmed ERP destination/location, final landed cost and physical-arrival evidence are required",
      "IC_RECEIPT_INPUT",
      422
    );
  }
}

export async function loadReceivableLinkedTrade(input: ReceiveIntercompanyTradeInput, actor: EditIdentity) {
  validateLinkedReceiptInput(input);
  const fingerprint = receiptFingerprint(input);
  const trade = await assertTradeAccess(input.tradeId, actor);
  // Allow the Properties Owner/Developer to receive directly from its
  // canonical container detail *only* if the same user also holds a verified
  // receiving role in the destination ERP. No role or company impersonation.
  await requireReceivingPairPermission(trade, actor);
  if (input.allowStockVariance === true && actor.initiatingCompanyId !== trade.destinationCompanyId) {
    rejectEdit("Approve stock shortage settlement from the receiving ERP company", "IC_RECEIPT_VARIANCE_ACCESS", 403);
  }
  return { fingerprint, trade };
}
