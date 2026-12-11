/** Net Position totals are authoritative on the server. Stock adjustments
 * already change inventory; GC movement already belongs to the server's
 * intercompany payable. Never add a second client-side accounting entry. */
export function getErpNetPositionAdjustments(
  data: { stockAdjustmentNet?: number; onUsTotal: number; netPosition: number; netPositionLabel: string },
  gcAmount: number | null | undefined,
  _fromDate?: string
) {
  return {
    adjustment: data.stockAdjustmentNet ?? 0,
    gcAvailable: gcAmount != null && Number.isFinite(gcAmount),
    onUsTotal: data.onUsTotal,
    netPos: data.netPosition,
    netPositionLabel: data.netPositionLabel,
    rows: [],
  };
}
