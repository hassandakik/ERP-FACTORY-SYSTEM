/** An operator must enable the specific reviewed receipt during a controlled
 * rollout. Neither the generic preview flag nor a session enables applying. */
export function receiptAmendmentTargetMatches(tradeId: number, receiptId: number) {
  return (
    process.env.ERP_LINKED_RETURN_REPLAY_APPLY_TRADE_ID === String(tradeId) &&
    process.env.ERP_LINKED_RETURN_REPLAY_APPLY_RECEIPT_ID === String(receiptId)
  );
}

export function receiptAmendmentEnabledFor(tradeId: number, receiptId: number) {
  return (
    process.env.ERP_LINKED_RETURN_REPLAY_APPLY_ENABLED === "1" && receiptAmendmentTargetMatches(tradeId, receiptId)
  );
}
