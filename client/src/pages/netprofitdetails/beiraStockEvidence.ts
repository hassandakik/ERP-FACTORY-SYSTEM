/**
 * The completed Beira stock audit's figures, shown beside Net Position.
 * They document the audit and are not journal entries.
 */
const HISTORICAL_STOCK_DATE = "2026-09-14";

export function beiraStockEvidence(beira: boolean, fromDate: string | undefined, toDate: string | undefined) {
  const coversAuditDate =
    (!fromDate || fromDate <= HISTORICAL_STOCK_DATE) && (!toDate || toDate >= HISTORICAL_STOCK_DATE);
  const allTime = !fromDate && !toDate;
  return {
    historicalStockDifference: beira && coversAuditDate ? 114.66 : 0,
    allTimeEvidence:
      beira && allTime
        ? [
            { label: "Offload allocation rounding · TLLU7562412", value: 0.09 },
            { label: "Stock value difference · HS0173 and HS0085", value: 0.02 },
            { label: "Sales cost field difference · six lines", value: -29.97 },
          ]
        : [],
  };
}
