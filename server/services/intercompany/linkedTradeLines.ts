import { MoneyDecimal } from "../../lib/money";
import { cents } from "./payment-core/tradeRevisionMath";
import { requireUnreceived } from "./tradeSyncHelpers";
import { rejectEdit, type LinkedTradeEditInput, type TradeData } from "./tradeSyncLoadTradeTx";

export function validatedTradeLines(data: TradeData, input: LinkedTradeEditInput) {
  requireUnreceived(data);
  if (data.trade.version !== input.expectedVersion)
    rejectEdit("Another edit changed this trade; refresh", "IC_EDIT_STALE_VERSION");
  if (
    input.lines.length !== data.links.length ||
    new Set(input.lines.map((l) => l.lineLinkId)).size !== input.lines.length
  ) {
    rejectEdit("Submit every linked row exactly once", "IC_EDIT_LINES", 422);
  }
  const src = new Map(data.source.flatMap((g) => g.lines.map((l) => [l.id, l] as const)));
  const dst = new Map(data.destination.lines.map((l) => [l.id, l] as const));
  const link = new Map(data.links.map((l) => [l.id, l] as const));

  return function lookup(edited: LinkedTradeEditInput["lines"][number]) {
    const paired = link.get(edited.lineLinkId);
    if (!paired) rejectEdit("Line is not part of this trade", "IC_EDIT_LINES", 422);
    const a = src.get(paired.sourceLineId),
      c = dst.get(paired.destinationLineId);
    if (
      !a ||
      !c ||
      !new MoneyDecimal(String(a.quantity)).eq(new MoneyDecimal(String(c.quantity))) ||
      cents(a.rate).toFixed(2) !== cents(c.rate).toFixed(2) ||
      cents(a.lineTotal).toFixed(2) !== cents(c.lineTotal).toFixed(2)
    ) {
      rejectEdit("Existing source and destination lines disagree; investigation required");
    }
    if (!edited.itemName?.trim() || edited.itemName.length > 300)
      rejectEdit("Invalid item description", "IC_EDIT_INPUT", 422);

    return { paired, a, c };
  };
}
