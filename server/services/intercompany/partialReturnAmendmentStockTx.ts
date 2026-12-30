import { planLinkedNetRemovalTx } from "./planLinkedNetRemovalTx";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { isPerpetualInventoryActive } from "../accounting/perpetualInventory/cutover";
import { qualifyPartialReturnReplay } from "./partialReturnReplayQualification";
import {
  lockAllStock,
  lockBalance,
  assertBalance,
  inverseArticleTx,
  refuseStock,
  type AmendmentStockContext,
  type Article,
} from "./partialReturnStockInverseTx";
import { replayReceipt, replaySale, compensateDatedReceiptAndReturns } from "./partialReturnStockReapplyTx";
type Proposal = ReturnType<typeof qualifyPartialReturnReplay>["proposals"][number];
async function replayArticle(tx: DbTransaction, ctx: AmendmentStockContext, article: Article, proposal: Proposal) {
  const inverses = await inverseArticleTx(tx, ctx, article);
  const receipt = await replayReceipt(tx, ctx, article);
  const sales = [];
  for (const change of proposal.changes) sales.push(await replaySale(tx, ctx, article, change));
  await compensateDatedReceiptAndReturns(tx, ctx, article);
  const final = await lockBalance(tx, ctx, article.item.stockItemId);
  assertBalance(final, { quantity: proposal.quantity, value: proposal.newInventory, rate: proposal.newRate });
  return { stockItemId: article.item.stockItemId, inverses, receipt, sales };
}
/** INTERNAL transaction step; not independently callable correction. The future
 * orchestrator owns pair locks, exact reviewed re-read, immutable authority
 * and ledger reconciliation in this same transaction. */
export async function replayPeriodicPartialReturnStockTx(tx: DbTransaction, ctx: AmendmentStockContext) {
  if (await isPerpetualInventoryActive(tx, ctx.companyId, ctx.diagnostic.originalPostingDate))
    refuseStock("AMENDMENT_PERPETUAL_MODE_UNSUPPORTED");
  const proof = qualifyPartialReturnReplay(ctx.diagnostic, "periodic");
  const articles = await lockAllStock(tx, ctx);
  const removals = await planLinkedNetRemovalTx(tx, ctx.diagnostic);
  const results = [];
  for (const article of articles) {
    const proposal = defined(
      proof.proposals.find((row) => row.stockItemId === article.item.stockItemId),
      "reviewed article proposal"
    );
    const removal = defined(removals.find((row) => row.stockItemId === proposal.stockItemId), "removal");
    const scoped = { ...ctx, closedPairBalance: removal.closedPairBalance };
    results.push(await replayArticle(tx, scoped, article, proposal));
  }
  return { proof, results, removals };
}
