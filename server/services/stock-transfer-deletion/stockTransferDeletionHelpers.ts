// Extracted from ./stockTransferDeletion.ts
import { and, eq, inArray } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import { locations, stockItems } from "@shared/schema";

export class StockTransferDeletionError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "StockTransferDeletionError";
  }
}

export function sortStockTransferDeletionItems<
  T extends {
    sourceLocationId: number | null;
    stockItemId: number;
  },
>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => Number(a.sourceLocationId ?? 0) - Number(b.sourceLocationId ?? 0) || a.stockItemId - b.stockItemId
  );
}

export async function assertPersistedTransferScope(input: {
  tx: DbTransaction;
  companyId: number;
  destinationLocationId: number;
  items: Array<{ sourceLocationId: number; stockItemId: number }>;
}): Promise<void> {
  const { tx, companyId, destinationLocationId, items } = input;
  const locationIds = Array.from(new Set([destinationLocationId, ...items.map((item) => item.sourceLocationId)]));
  const validLocations = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.companyId, companyId), inArray(locations.id, locationIds)));
  if (validLocations.length !== locationIds.length) {
    throw new StockTransferDeletionError(
      "STOCK_TRANSFER_DELETE_SCOPE_INVALID",
      "One or more stock transfer locations do not belong to the current company",
      409
    );
  }

  const itemIds = Array.from(new Set(items.map((item) => item.stockItemId)));
  const validItems = await tx
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, itemIds)));
  if (validItems.length !== itemIds.length) {
    throw new StockTransferDeletionError(
      "STOCK_TRANSFER_DELETE_SCOPE_INVALID",
      "One or more stock transfer items do not belong to the current company",
      409
    );
  }
}
