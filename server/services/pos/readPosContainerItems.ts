import type { Response } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { poLineItems, spContainerLines, spContainers, stockItems } from "@shared/schema";
import { db } from "../../db";
import type { RawContainerRow } from "../../lib/gitHelpers";
import { resolvePosContainerPoIds } from "./resolvePosContainerPoIds";

/** Project only the POS-safe columns after the route has verified the assigned location. */
export async function readPosContainerItems(container: RawContainerRow, companyId: number, res: Response) {
  if (container.id < 0) {
    if (container.companyId !== companyId) {
      res.status(404).json({ message: "Container not found" });
      return null;
    }
    return readPartnerItems(-container.id, companyId);
  }

  const poIds = await resolvePosContainerPoIds(container, companyId, res);
  if (!poIds) return null;
  if (!poIds.length) return [];
  const lines = await db
    .select({
      itemName: poLineItems.itemName,
      quantity: poLineItems.quantity,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
    })
    .from(poLineItems)
    .leftJoin(stockItems, and(eq(stockItems.id, poLineItems.stockItemId), eq(stockItems.companyId, companyId)))
    .where(inArray(poLineItems.poId, poIds))
    .orderBy(poLineItems.id);

  return lines.map((line) => ({
    itemName: line.stockItemName || line.itemName || "Item",
    itemCode: line.stockItemCode || "",
    quantity: String(line.quantity ?? "0"),
  }));
}

async function readPartnerItems(containerId: number, companyId: number) {
  const lines = await db
    .select({
      description: spContainerLines.description,
      itemCode: spContainerLines.articleCode,
      quantity: spContainerLines.qty,
    })
    .from(spContainerLines)
    .innerJoin(
      spContainers,
      and(eq(spContainers.id, spContainerLines.containerId), eq(spContainers.companyId, companyId))
    )
    .where(
      and(
        eq(spContainerLines.containerId, containerId),
        eq(spContainerLines.companyId, companyId),
        eq(spContainers.status, "open")
      )
    )
    .orderBy(spContainerLines.id);

  return lines.map((line) => ({
    itemName: line.description?.trim() || line.itemCode || "Item",
    itemCode: line.itemCode,
    quantity: String(line.quantity),
  }));
}
