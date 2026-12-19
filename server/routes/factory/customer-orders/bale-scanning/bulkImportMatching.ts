import { factoryBales } from "@shared/schema";
import { or, sql, inArray } from "drizzle-orm";

export function buildMatchConditions(matchingProductIds: number[], codeLower: string) {
  return matchingProductIds.length > 0
    ? or(sql`LOWER(${factoryBales.articleCode}) = ${codeLower}`, inArray(factoryBales.productId, matchingProductIds))
    : sql`LOWER(${factoryBales.articleCode}) = ${codeLower}`;
}

export function buildProposedForThisArticle(pendingByArticle: Map<string, number>, normalized: string) {
  return (pendingByArticle.get(normalized) || 0) + 1;
}

export function isOrderUnavailable(
  currentOrder: { deletedAt: unknown; proformaIdUsed: number | null; status: string } | undefined | null,
  proformaId: number | null
) {
  return (
    !currentOrder ||
    currentOrder.deletedAt ||
    currentOrder.proformaIdUsed !== proformaId ||
    !["DRAFT", "LOADING", "PENDING_VERIFICATION"].includes(currentOrder.status) ||
    (currentOrder.proformaIdUsed && currentOrder.status === "PENDING_VERIFICATION")
  );
}
