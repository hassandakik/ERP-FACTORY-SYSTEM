import { and, eq, sql } from "drizzle-orm";
import { intercompanyTradeRevisions, intercompanyAuditEvents } from "@shared/schema";
import { z } from "zod";
import type { DatabaseOrTransaction } from "../../db";
import { cents, requireCostEqual } from "./payment-core/tradeRevisionMath";
import { sumMoney } from "../../lib/money";
import type Decimal from "decimal.js";

const money = z.string().regex(/^\d+(\.\d{1,2})?$/);
const details = z.object({
  receiptId: z.number().int().positive(),
  documentReference: z.string(),
  goodsCredit: money,
  documentCredit: money,
  documentCharges: money,
  totalCredit: money,
  inventoryRelief: money,
  rows: z.array(
    z.object({
      movementId: z.number().int().positive(),
      receiptItemId: z.number().int().positive(),
      stockItemId: z.number().int().positive(),
      sourceLineId: z.number().int().positive(),
      destinationLineId: z.number().int().positive(),
      quantity: z.string(),
      goodsCredit: money,
      reference: z.string(),
      inventoryRelief: money,
    })
  ),
});
export async function readLinkedPartialReturn(executor: DatabaseOrTransaction, tradeId: number) {
  const [revision] = await executor
    .select()
    .from(intercompanyTradeRevisions)
    .where(
      and(
        eq(intercompanyTradeRevisions.tradeId, tradeId),
        eq(intercompanyTradeRevisions.kind, "partial_return"),
        eq(intercompanyTradeRevisions.state, "completed"),
        sql`NOT EXISTS (SELECT 1 FROM public.intercompany_trade_revisions folded
          WHERE folded.trade_id=${intercompanyTradeRevisions.tradeId} AND folded.kind='line_edit'
          AND folded.state='completed' AND folded.evidence->>'foldedPartialReturnId'=${intercompanyTradeRevisions.id}::text)`
      )
    );
  if (!revision) return null;
  const [audit] = await executor
    .select({ payload: intercompanyAuditEvents.payload })
    .from(intercompanyAuditEvents)
    .where(eq(intercompanyAuditEvents.eventKey, "ic-trade-revision:" + revision.id));
  const parsed = details.parse((audit?.payload as { partialReturn?: unknown } | undefined)?.partialReturn);
  requireCostEqual("Return goods", sumMoney(parsed.rows.map((row) => row.goodsCredit)), cents(parsed.goodsCredit));
  requireCostEqual("Return credit", cents(parsed.goodsCredit).plus(parsed.documentCredit), cents(parsed.totalCredit));
  requireCostEqual(
    "Return inventory",
    sumMoney(parsed.rows.map((row) => row.inventoryRelief)),
    cents(parsed.inventoryRelief)
  );
  requireCostEqual(
    "Return revision",
    cents(revision.amountBefore).minus(parsed.totalCredit),
    cents(revision.amountAfter)
  );
  return {
    ...parsed,
    revisionId: revision.id,
    netLandedCost: revision.amountAfter,
    postingDate: revision.postingDate,
    voucherIds: revision.postedVoucherIds,
  };
}
export async function validateReturnedImportCost(
  executor: DatabaseOrTransaction,
  tradeId: number,
  total: Decimal,
  confirmed: string | null
) {
  const partial = await readLinkedPartialReturn(executor, tradeId);
  requireCostEqual(
    "Confirmed import cost",
    partial ? total.minus(partial.totalCredit) : total,
    cents(confirmed ?? "0")
  );
}
