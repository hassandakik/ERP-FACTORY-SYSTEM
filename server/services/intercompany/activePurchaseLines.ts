import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import type { TradeData } from "./tradeSyncLoadTradeTx";

type Line = TradeData["destination"]["lines"][number];

export async function activePurchaseLines(tx: DatabaseOrTransaction, tradeId: number,
  lines: Line[], links: TradeData["links"], source: boolean) {
  const zeros = lines.filter(l => Number(l.quantity) === 0 && Number(l.lineTotal) === 0);
  if (!zeros.length) return { lines, links };
  const result = await tx.execute<{ src: string; dst: string }>(sql`
    SELECT item->>'sourceLineId' AS src, item->>'destinationLineId' AS dst
    FROM public.intercompany_trade_revisions folded
    JOIN public.intercompany_trade_revisions credit ON credit.trade_id=folded.trade_id
      AND credit.id::text=folded.evidence->>'foldedPartialReturnId'
    CROSS JOIN LATERAL jsonb_array_elements(credit.evidence#>'{partialReturn,rows}') item
    WHERE folded.trade_id=${tradeId} AND folded.state='completed' AND folded.kind='line_edit'
      AND credit.kind='partial_return' AND credit.state='completed'`);
  const ids = new Set(result.rows.map(r => Number(source ? r.src : r.dst)));
  const archived = new Set(zeros.filter(l => ids.has(l.id)).map(l => l.id));
  return { lines: lines.filter(l => !archived.has(l.id)),
    links: links.filter(l => !archived.has(source ? l.sourceLineId : l.destinationLineId)) };
}

export async function omitReturnedPairs(tx: DatabaseOrTransaction, tradeId: number,
  src: Line[], dst: Line[], links: TradeData["links"]) {
  const a = await activePurchaseLines(tx, tradeId, src, links, true);
  const b = await activePurchaseLines(tx, tradeId, dst, links, false);
  if (a.links.length !== b.links.length || a.links.some((l, i) => b.links[i].id !== l.id))
    throw Error("Unpaired returned purchase line");
  return { sourceLines: a.lines, destinationLines: b.lines, activeLinks: a.links };
}
