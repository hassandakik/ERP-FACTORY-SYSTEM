import { alias } from "drizzle-orm/pg-core";
import { and, eq, isNull } from "drizzle-orm";
import { intercompanyTrades, intercompanyTradeLineLinks, poLineItems, stockGroups, stockItems } from "@shared/schema";
import { db } from "../../db";

/** Use the actual destination PO identity, never a suffix guess or a global stock alias. */
export async function readVerificationDestinationCodes(containerId: number, companyId: number, destinationId: number | null) {
  const codes = new Map<string, string>();
  if (!destinationId || companyId === destinationId) return codes;
  const destinationLine = alias(poLineItems, "verification_destination_line");
  const destinationStock = alias(stockItems, "verification_destination_stock");
  const rows = await db.select({ source: stockItems.code, destination: destinationStock.code })
    .from(intercompanyTrades)
    .innerJoin(intercompanyTradeLineLinks, eq(intercompanyTradeLineLinks.tradeId, intercompanyTrades.id))
    .innerJoin(poLineItems, eq(poLineItems.id, intercompanyTradeLineLinks.sourceLineId))
    .innerJoin(destinationLine, and(eq(destinationLine.id, intercompanyTradeLineLinks.destinationLineId),
      eq(destinationLine.poId, intercompanyTrades.destinationPoId)))
    .innerJoin(stockItems, and(eq(stockItems.id, poLineItems.stockItemId),
      eq(stockItems.companyId, intercompanyTrades.sourceCompanyId), isNull(stockItems.deletedAt)))
    .innerJoin(stockGroups, and(eq(stockGroups.id, stockItems.stockGroupId), eq(stockGroups.companyId, companyId),
      eq(stockGroups.code, "EG"), isNull(stockGroups.deletedAt)))
    .innerJoin(destinationStock, and(eq(destinationStock.id, destinationLine.stockItemId),
      eq(destinationStock.companyId, intercompanyTrades.destinationCompanyId), isNull(destinationStock.deletedAt)))
    .where(and(eq(intercompanyTrades.physicalContainerId, containerId), eq(intercompanyTrades.sourceCompanyId, companyId),
      eq(intercompanyTrades.destinationCompanyId, destinationId), eq(intercompanyTrades.state, "active")));
  const candidates = new Map<string, Set<string>>();
  for (const row of rows) {
    const source = row.source.trim().toUpperCase();
    if (!/^EG\d+-LSHI$/.test(source)) continue;
    const matches = candidates.get(source) ?? new Set<string>();
    matches.add(row.destination.trim().toUpperCase());
    candidates.set(source, matches);
  }
  for (const [source, matches] of candidates) {
    const original = source.slice(0, -"-LSHI".length);
    if (matches.size === 1 && matches.has(original)) codes.set(source, original);
  }
  return codes;
}
