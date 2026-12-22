import { type OrderLike, type LoadingStats } from "./InvoiceSummaryBarHelpers";

export function calculateExpectedTotals(
  order: OrderLike,
  stats: LoadingStats,
  getEstimatedKg: (order: OrderLike, bales: number) => number,
  getEstimatedPrice: (order: OrderLike, bales: number) => number
) {
  const expected = parseFloat(order.proformaExpectedBales || "0");
  const loaded = order.totalQtyBales || 0;
  const notReq = parseInt(order.loadedNotInProformaBales || "0");

  if (expected > 0) {
    if (loaded < expected) {
      // Under loaded order: remaining bales needed
      const rem = expected - loaded;
      stats.remainingBales += rem;
      stats.remainingKg += getEstimatedKg(order, rem);
      stats.remainingPrice += getEstimatedPrice(order, rem);
      // Under loaded: what's currently loaded in these orders
      stats.underLoadedBales += loaded;
      stats.underLoadedKg += parseFloat(order.totalWeightKg || "0");
      stats.underLoadedPrice += parseFloat(order.grandTotal || "0");
    } else if (loaded > expected) {
      // Overloaded order: excess bales
      const over = loaded - expected;
      stats.overloadedBales += over;
      stats.overloadedKg += getEstimatedKg(order, over);
      stats.overloadedPrice += getEstimatedPrice(order, over);
    }
  }

  if (notReq > 0) {
    stats.notRequestedBales += notReq;
    // Estimate kg/price for not-requested bales using order average
    stats.notRequestedKg += getEstimatedKg(order, notReq);
    stats.notRequestedPrice += getEstimatedPrice(order, notReq);
  }
}
