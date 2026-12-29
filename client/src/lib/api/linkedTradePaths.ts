/** One linked trade between two companies: its purchase order edit and its partial return. */
export const linkedTradePath = (tradeId: number | null | undefined) =>
  `/api/intercompany-container-trading/linked-trades/${tradeId}`;
