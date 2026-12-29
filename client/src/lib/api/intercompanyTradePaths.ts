/** Paths of one linked intercompany trade, beyond the fixed endpoints in `API.intercompanyContainerTrading`. */
export const INTERCOMPANY_TRADE_PATHS = {
  linkedTrade: (tradeId: number | undefined) => `/api/intercompany-container-trading/linked-trades/${tradeId}`,
} as const;
