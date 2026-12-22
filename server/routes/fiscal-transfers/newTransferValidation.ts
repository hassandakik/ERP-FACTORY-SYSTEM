import { db } from "../../db";
import { companies } from "@shared/schema";
import { eq } from "drizzle-orm";
import { HttpError } from "../../lib/httpError";
import { parseMoneyInput } from "../../lib/money";
import type { Response } from "express";
import type { readStockTransferCreateBody } from "./readStockTransferCreateBody";

type Body = Extract<ReturnType<typeof readStockTransferCreateBody>, { done: false }>;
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
  destinationLocationId: Body["destinationLocationId"],
  res: Response
) {
  // Input validation assertions for inventory safety
  const itemRefusal = newTransferItemRefusal(items, sourceLocationId);
  if (itemRefusal) return { done: true as const, value: res.status(400).json({ message: itemRefusal }) };
  if (isNaN(Number(destinationLocationId))) {
    return {
      done: true as const,
      value: res.status(400).json({ message: `Invalid destinationLocationId: ${destinationLocationId}` }),
    };
  }
}
export function checkTransferSources(
  items: Parameters<typeof newTransferItemRefusal>[0],
  sourceLocationId: unknown,
  destinationLocationId: unknown,
  res: Response
) {
  // Validate each item has a valid source location
  for (const item of items) {
    const itemSourceId = item.sourceLocationId || sourceLocationId;
    if (!itemSourceId) {
      return {
        done: true as const,
        value: res.status(400).json({ message: "Each item must have a source location" }),
      };
    }
    if (itemSourceId === destinationLocationId) {
      return {
        done: true as const,
        value: res.status(400).json({ message: `Item ${item.stockItemId}: Source and destination cannot be the same` }),
      };
    }
  }
}
/** Stock Transfer Orders need a company that allows manual orders and, when charged, the charge ledger. */
export async function checkOrderCompany(companyId: number | undefined, res: Response, charged: boolean) {
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  const [company] = await db
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (charged && (!company || company.companyType === "supplier_partner")) {
    throw new HttpError(400, "This company does not use the supported stock transfer charge ledger.");
  }
  if (company?.companyType === "retail") {
    return {
      done: true as const,
      value: res.status(403).json({
        code: "RETAIL_MANUAL_VOUCHER_TYPE_BLOCKED",
        message: "Stock Transfer Orders cannot be created manually in Retail mode.",
      }),
    };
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
  destinationLocationId: unknown,
  res: Response
) {
  // Compute multi-source detection
  const uniqueSourceIds = new Set(items.map((i) => i.sourceLocationId || sourceLocationId).filter(Boolean));
  const resolvedHeaderSourceId = uniqueSourceIds.size === 1 ? Array.from(uniqueSourceIds)[0] : null;

  // Validate source/dest not the same (only for single-source mode)
  if (resolvedHeaderSourceId && resolvedHeaderSourceId === destinationLocationId) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "Source and destination must be different" }),
    };
  }

  return { done: false as const, resolvedHeaderSourceId };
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
