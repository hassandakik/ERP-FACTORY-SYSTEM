/** Paths of one linked intercompany trade, beyond the fixed endpoints in `API.intercompanyContainerTrading`. */
export const INTERCOMPANY_TRADE_PATHS = {
  replayPreview: (tradeId: number, receiptId: number, expectedVersion: number) =>
    `/api/intercompany-container-trading/linked-trades/${tradeId}/partial-return-replay-preview?receiptId=${receiptId}&expectedVersion=${expectedVersion}`,
  replayApply: (tradeId: number) =>
    `/api/intercompany-container-trading/linked-trades/${tradeId}/partial-return-replay-apply`,
  linkedTrade: (tradeId: number | undefined) => `/api/intercompany-container-trading/linked-trades/${tradeId}`,
} as const;
