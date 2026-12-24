/** The lines of a new stock transfer, inserted together and returned in the order given. */
import { stockTransferItems, type StockTransferItem } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { statementChunks } from "./stockRowKeys";

export async function insertTransferLinesTx(
  tx: DbTransaction,
  lines: ReadonlyArray<typeof stockTransferItems.$inferInsert>
): Promise<StockTransferItem[]> {
  const inserted: StockTransferItem[] = [];
  for (const chunk of statementChunks(lines)) {
    inserted.push(...(await tx.insert(stockTransferItems).values(chunk).returning()));
  }
  // Ids follow the order of the VALUES list, RETURNING is only that order in practice.
  return inserted.sort((a, b) => a.id - b.id);
}
