import { cents, fullPoCost } from "./payment-core/tradeRevisionMath";
import { exactDestinationReceiptPlan } from "./planLinkedTradeReceipt";
import type { TradeData } from "./tradeSyncLoadTradeTx";
import type { readLinkedPartialReturn } from "./linkedReceiptPartialReturnEvidence";
import { sumMoney, toMoney } from "../../lib/money";
import { defined } from "@shared/defined";

type Partial = NonNullable<Awaited<ReturnType<typeof readLinkedPartialReturn>>>;

type Line = TradeData["destination"]["lines"][number];
type ReturnLine = Partial["rows"][number];
function assertReturnLineIdentity(data: TradeData, line: Line, row: ReturnLine) {
  if (
    row.stockItemId !== line.stockItemId ||
    !data.links.some((link) => link.destinationLineId === line.id && link.sourceLineId === row.sourceLineId)
  )
    throw new Error("Return line does not match the original purchase");
}
function validateReturnedLineAmount(line: Line, row: ReturnLine) {
  const qty = toMoney(line.quantity).minus(row.quantity);
  const value = cents(line.lineTotal).minus(row.goodsCredit);
  if (qty.lt(0) || value.lt(0)) throw new Error("Return exceeds original purchase line");
  if (!cents(toMoney(row.quantity).times(line.rate)).eq(row.goodsCredit))
    throw new Error("Return credit differs from original purchase rate");
  if (qty.isZero() && !value.isZero()) throw new Error("Returned purchase retains value");
  return { qty, value };
}
function amendReturnedLine(data: TradeData, line: Line, row: ReturnLine) {
  assertReturnLineIdentity(data, line, row);
  const { qty, value } = validateReturnedLineAmount(line, row);
  return qty.isZero() ? [] : [{ ...line, quantity: qty.toFixed(3), lineTotal: value.toFixed(2) }];
}
function verifyReceiptBasis(po: TradeData["destination"]["po"], receipt: NonNullable<TradeData["received"]>) {
  if (po.currency !== "USD" || !cents(po.discount ?? "0").isZero()) throw new Error("Unsupported purchase basis");
  if (!cents(receipt.localChargeTotal).isZero() || receipt.accountingBasis !== "git")
    throw new Error("Unsupported receipt basis");
}
function verifyReturnTotals(
  data: TradeData,
  partial: Partial,
  amounts: {
    landedAfter: ReturnType<typeof cents>;
    originalCost: ReturnType<typeof cents>;
    goodsAfter: ReturnType<typeof cents>;
    originalGoods: ReturnType<typeof cents>;
  }
) {
  const receipt = defined(data.received, "original receipt");
  if (!amounts.landedAfter.eq(partial.netLandedCost) || !amounts.originalCost.eq(receipt.landedCost))
    throw new Error("Original and amended landed totals do not reconcile");
  if (!amounts.goodsAfter.eq(amounts.originalGoods.minus(partial.goodsCredit)))
    throw new Error("Original and amended goods totals do not reconcile");
  if (
    !cents(data.destination.po.documentCharges ?? "0")
      .minus(partial.documentCredit)
      .eq(partial.documentCharges)
  )
    throw new Error("Original and amended document charges do not reconcile");
}

/** Reuse the original receipt allocation, not a price or kg approximation. */
export function planPartialReturnReplay(data: TradeData, partial: Partial) {
  const po = data.destination.po;
  const receipt = defined(data.received, "original receipt");
  verifyReceiptBasis(po, receipt);
  const originalCost = fullPoCost(po);
  const originalGoods = cents(po.itemsTotal ?? "0");
  const original = exactDestinationReceiptPlan(
    data.destination.lines,
    originalGoods.toFixed(2),
    originalCost.toFixed(2)
  );
  const returned = new Map(partial.rows.map((row) => [row.destinationLineId, row]));
  if (returned.size !== partial.rows.length) throw new Error("Ambiguous returned purchase lines");
  const remaining = data.destination.lines.flatMap((line) => {
    const row = returned.get(line.id);
    if (!row) return [line];
    returned.delete(line.id);
    return amendReturnedLine(data, line, row);
  });
  if (returned.size) throw new Error("Unmatched returned purchase lines");
  const landedAfter = originalCost.minus(partial.totalCredit);
  const goodsAfter = sumMoney(remaining.map((line) => line.lineTotal));
  verifyReturnTotals(data, partial, { landedAfter, originalCost, goodsAfter, originalGoods });
  const amended = exactDestinationReceiptPlan(remaining, goodsAfter.toFixed(2), landedAfter.toFixed(2));
  return {
    original,
    amended,
    landedBefore: originalCost.toFixed(2),
    landedAfter: landedAfter.toFixed(2),
    goodsBefore: originalGoods.toFixed(2),
    goodsAfter: goodsAfter.toFixed(2),
  };
}
