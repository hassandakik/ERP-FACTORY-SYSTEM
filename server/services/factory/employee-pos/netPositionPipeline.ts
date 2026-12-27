import { loadRefSacNetPosition } from "../refSacStockReport";
import { toMoney } from "../../../lib/money";
import type { computeNetPositionSupplierBalances } from "../../../routes/factory/employee-pos/netPositionSupplierBalances";
import type { loadNetPositionConfigFx } from "./netPositionLedgerBalances";

export type ComputeNetPositionSupplierBalancesResult = Awaited<ReturnType<typeof computeNetPositionSupplierBalances>>;
export type LoadNetPositionConfigFxResult = Awaited<ReturnType<typeof loadNetPositionConfigFx>>;

/** The live report counts the Ref Sac stock on top; a historical one leaves the value as computed. */
export function withCurrentRefSacStock(
  value: number,
  refSacStock: Awaited<ReturnType<typeof loadRefSacNetPosition>>
): number {
  if (refSacStock?.basis !== "current") return value;
  return toMoney(value).plus(refSacStock.includedSellingUsd).toNumber();
}
