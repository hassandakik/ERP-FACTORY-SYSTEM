export function isUsablePrice(price: number) {
  return Number.isFinite(price) && price > 0;
}

export function calculateProfitMetrics(avgSellingPrice: number | null, baseCostProfit: number | null) {
  const profitPercent =
    avgSellingPrice != null && avgSellingPrice > 0 && baseCostProfit != null
      ? (baseCostProfit / avgSellingPrice) * 100
      : null;
  const status =
    avgSellingPrice == null
      ? "no_sales_data"
      : baseCostProfit != null && baseCostProfit > 0
        ? "gaining"
        : baseCostProfit != null && baseCostProfit < 0
          ? "losing"
          : "break_even";
  return { profitPercent, status };
}
