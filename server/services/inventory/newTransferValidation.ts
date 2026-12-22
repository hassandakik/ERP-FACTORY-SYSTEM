import { db } from "../../db";
import { companies } from "@shared/schema";
import { eq } from "drizzle-orm";
import { HttpError } from "../../lib/httpError";
import { parseMoneyInput } from "../../lib/money";

import type { readStockTransferCreateBody } from "../../routes/fiscal-transfers/readStockTransferCreateBody";

type Body = Extract<ReturnType<typeof readStockTransferCreateBody>, { items: unknown }>;
function newTransferItemRefusal(
  items: Array<{ sourceLocationId?: unknown; stockItemId?: unknown; quantity?: unknown }>,
  sourceLocationId: unknown
): string | null {
  for (const item of items) {
    const itemSourceId = item.sourceLocationId || sourceLocationId;
    if (!itemSourceId || isNaN(Number(itemSourceId))) {
      return `Invalid sourceLocationId for item ${item.stockItemId}: ${itemSourceId}`;
    }
    if (!item.stockItemId || isNaN(Number(item.stockItemId))) return `Invalid stockItemId: ${item.stockItemId}`;
    const qty = parseMoneyInput(item.quantity);
    if (!qty || !qty.gt(0)) return `Invalid quantity for item ${item.stockItemId}: ${item.quantity}`;
  }
  return null;
}

export function validateTransferItems(
  items: Body["items"],
  sourceLocationId: Body["sourceLocationId"],
  destinationLocationId: Body["destinationLocationId"]
) {
  // Input validation assertions for inventory safety
  const itemRefusal = newTransferItemRefusal(items, sourceLocationId);
  if (itemRefusal) throw new HttpError(400, itemRefusal);
  if (isNaN(Number(destinationLocationId))) {
    throw new HttpError(400, `Invalid destinationLocationId: ${destinationLocationId}`);
  }
}
export function checkTransferSources(
  items: Parameters<typeof newTransferItemRefusal>[0],
  sourceLocationId: unknown,
  destinationLocationId: unknown
) {
  // Validate each item has a valid source location
  for (const item of items) {
    const itemSourceId = item.sourceLocationId || sourceLocationId;
    if (!itemSourceId) {
      throw new HttpError(400, "Each item must have a source location");
    }
    if (itemSourceId === destinationLocationId) {
      throw new HttpError(400, `Item ${item.stockItemId}: Source and destination cannot be the same`);
    }
  }
}
/** Stock Transfer Orders need a company that allows manual orders and, when charged, the charge ledger. */
export async function checkOrderCompany(companyId: number | undefined, charged: boolean) {
  if (!companyId) throw new HttpError(400, "No company selected");
  const [company] = await db
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (charged && (!company || company.companyType === "supplier_partner")) {
    throw new HttpError(400, "This company does not use the supported stock transfer charge ledger.");
  }
  if (company?.companyType === "retail") {
    throw new HttpError(
      403,
      "Stock Transfer Orders cannot be created manually in Retail mode.",
      "RETAIL_MANUAL_VOUCHER_TYPE_BLOCKED"
    );
  }
}

export function startsNewTransfer(voucherId: unknown, sourceLocationId: unknown, items: Body["items"]) {
  return Boolean(
    !voucherId &&
    (sourceLocationId ||
      (items && items.length > 0 && items.every((i: { sourceLocationId?: unknown }) => i.sourceLocationId)))
  );
}

export function transferHeaderSource(
  items: Parameters<typeof newTransferItemRefusal>[0],
  sourceLocationId: Body["sourceLocationId"],
  destinationLocationId: unknown
) {
  // Compute multi-source detection
  const uniqueSourceIds = new Set(items.map((i) => i.sourceLocationId || sourceLocationId).filter(Boolean));
  const resolvedHeaderSourceId = uniqueSourceIds.size === 1 ? Array.from(uniqueSourceIds)[0] : null;

  // Validate source/dest not the same (only for single-source mode)
  if (resolvedHeaderSourceId && resolvedHeaderSourceId === destinationLocationId) {
    throw new HttpError(400, "Source and destination must be different");
  }

  return { resolvedHeaderSourceId };
}

export function containsUnownedSource(
  items: Parameters<typeof newTransferItemRefusal>[0],
  sourceLocationId: unknown,
  ownedLocations: ReadonlySet<number>
) {
  return items.some(
    (item: { sourceLocationId?: unknown }) => !ownedLocations.has(Number(item?.sourceLocationId || sourceLocationId))
  );
}
