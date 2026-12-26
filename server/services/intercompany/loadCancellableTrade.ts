// Extracted from ./cancel.ts
import { createHash } from "node:crypto";
import { assertTradeAccess, postingDay, rejectEdit, type EditIdentity, validateRequestKey } from "./tradeSync";

export type CancelIntercompanyTradeInput = {
  tradeId: number;
  expectedVersion: number;
  requestKey: string;
  postingDate: string;
  reason: string;
  cancellationEvidence: string;
  sharedChargeDecision: "none" | "redistributed";
  confirmGoodsNotReceived: boolean;
  confirmNoRealCashReversal: boolean;
};

export function cancellationFingerprint(input: CancelIntercompanyTradeInput) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        tradeId: input.tradeId,
        expectedVersion: input.expectedVersion,
        requestKey: input.requestKey,
        postingDate: input.postingDate,
        reason: input.reason.trim(),
        cancellationEvidence: input.cancellationEvidence.trim(),
        sharedChargeDecision: input.sharedChargeDecision,
        confirmGoodsNotReceived: input.confirmGoodsNotReceived,
        confirmNoRealCashReversal: input.confirmNoRealCashReversal,
      })
    )
    .digest("hex");
}

export function validateHistoricalOrOrdinaryCancellation(input: CancelIntercompanyTradeInput, actor: EditIdentity) {
  postingDay(input.postingDate);
  validateRequestKey(input.requestKey);
  if (
    !Number.isSafeInteger(input.tradeId) ||
    input.tradeId < 1 ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 1 ||
    !["Owner", "Developer"].includes(actor.actorRole) ||
    !["none", "redistributed"].includes(input.sharedChargeDecision) ||
    !input.confirmGoodsNotReceived ||
    !input.confirmNoRealCashReversal ||
    !input.reason?.trim() ||
    input.reason.trim().length < 3 ||
    input.reason.length > 1000 ||
    !input.cancellationEvidence?.trim() ||
    input.cancellationEvidence.trim().length < 8 ||
    input.cancellationEvidence.length > 2000
  ) {
    rejectEdit(
      "An Owner/Developer must verify the unreceived goods, both cash records, original invoice treatment and cancellation evidence",
      "IC_CANCEL_INPUT",
      422
    );
  }
}

export async function loadCancellableTrade(input: CancelIntercompanyTradeInput, actor: EditIdentity) {
  validateHistoricalOrOrdinaryCancellation(input, actor);
  const fingerprint = cancellationFingerprint(input);
  const trade = await assertTradeAccess(input.tradeId, actor);
  return { fingerprint, trade };
}
