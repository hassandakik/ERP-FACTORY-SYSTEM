import { netprofitdetailsText } from "@/i18n/catalog/netprofitdetails";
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
            { label: netprofitdetailsText("netprofitdetails.offloadAllocationRoundingTllu7"), value: 0.09 },
            { label: netprofitdetailsText("netprofitdetails.stockValueDifferenceHs0173"), value: 0.02 },
            { label: netprofitdetailsText("netprofitdetails.salesCostFieldDifference"), value: -29.97 },
          ]
        : [],
  };
}
