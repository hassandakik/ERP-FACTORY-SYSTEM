import Decimal from "decimal.js";

/** Management-report adjustments only. Never post another voucher or change ledger balances. */
export function getErpNetPositionAdjustments(
  data: { stockAdjustmentNet?: number; onUsTotal: number; netPosition: number; netPositionLabel: string },
  gcAmount: number | null | undefined,
  fromDate?: string
) {
  const adjustment = data.stockAdjustmentNet ?? 0;
  const stockLoss = adjustment < 0 ? -adjustment : 0;
  const gcAvailable = gcAmount != null && Number.isFinite(gcAmount);
  const gcPayable = gcAvailable ? gcAmount : 0;
  const extraLiabilities = new Decimal(stockLoss).plus(gcPayable);
  const onUsTotal = new Decimal(data.onUsTotal).plus(extraLiabilities).toDecimalPlaces(2).toNumber();
  const netPos = new Decimal(data.netPosition).minus(extraLiabilities).toDecimalPlaces(2).toNumber();
  const netPositionLabel = extraLiabilities.isZero()
    ? data.netPositionLabel
    : fromDate
      ? "Adjusted Net Position Change (selected period)"
      : "Adjusted Net Position";
  const rows = [
    ...(gcAvailable && gcPayable !== 0
      ? [{ name: "GC–LSHI Movement", code: "REPORT_GC_LSHI", category: "Reporting Adjustments", value: gcPayable }]
      : []),
    ...(stockLoss > 0
      ? [{ name: "Stock Adjustment (Loss)", code: "REPORT_STOCK_LOSS", category: "Reporting Adjustments", value: stockLoss }]
      : []),
  ];
  return { adjustment, gcAvailable, onUsTotal, netPos, netPositionLabel, rows };
}
