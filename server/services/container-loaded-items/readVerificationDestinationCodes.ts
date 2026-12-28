import { alias } from "drizzle-orm/pg-core";
import { and, eq, isNull } from "drizzle-orm";
import { intercompanyTrades, intercompanyTradeLineLinks, poLineItems, stockItems } from "@shared/schema";
import { db } from "../../db";
import { runWithLinkedBuyers } from "../security/addedCompanyScope";
import { eurogulfComparisonCodes } from "./eurogulfComparisonCodes";

export async function readVerificationDestinationCodes(
  containerId: number,
  companyId: number,
  destinationId: number | null,
  loaded: readonly { barcode: string | null }[]
) {
  if (!destinationId || companyId === destinationId) return new Map<string, string>();
  const destinationLine = alias(poLineItems, "verification_destination_line");
  const destinationStock = alias(stockItems, "verification_destination_stock");
  const rows = await runWithLinkedBuyers(companyId, [containerId], () =>
    db
      .select({ source: stockItems.code, destination: destinationStock.code })
      .from(intercompanyTrades)
      .innerJoin(intercompanyTradeLineLinks, eq(intercompanyTradeLineLinks.tradeId, intercompanyTrades.id))
      .innerJoin(poLineItems, eq(poLineItems.id, intercompanyTradeLineLinks.sourceLineId))
      .innerJoin(
        destinationLine,
        and(
          eq(destinationLine.id, intercompanyTradeLineLinks.destinationLineId),
          eq(destinationLine.poId, intercompanyTrades.destinationPoId)
        )
      )
      .innerJoin(
        stockItems,
        and(
          eq(stockItems.id, poLineItems.stockItemId),
          eq(stockItems.companyId, intercompanyTrades.sourceCompanyId),
          isNull(stockItems.deletedAt)
        )
      )
      .innerJoin(
        destinationStock,
        and(
          eq(destinationStock.id, destinationLine.stockItemId),
          eq(destinationStock.companyId, intercompanyTrades.destinationCompanyId),
          isNull(destinationStock.deletedAt)
        )
      )
      .where(
        and(
          eq(intercompanyTrades.physicalContainerId, containerId),
          eq(intercompanyTrades.sourceCompanyId, companyId),
          eq(intercompanyTrades.destinationCompanyId, destinationId),
          eq(intercompanyTrades.state, "active")
        )
      )
  );
  return eurogulfComparisonCodes(loaded, rows);
}
