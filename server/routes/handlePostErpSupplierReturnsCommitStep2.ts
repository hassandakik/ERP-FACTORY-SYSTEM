// Extracted from ./erpSupplierReturnCommitRoutes.ts
import Decimal from "decimal.js";
import { candidates, ReturnError, type Candidate } from "./erpSupplierReturnCandidates";
import type { DbTransaction } from "../db";
import type { handlePostErpSupplierReturnsCommitStep1 } from "./handlePostErpSupplierReturnsCommitStep1";

export async function handlePostErpSupplierReturnsCommitStep2(
  { body, companyId }: Pick<Awaited<ReturnType<typeof handlePostErpSupplierReturnsCommitStep1>>, "body" | "companyId">,
  matched: Array<{ source: Candidate; qty: Decimal }>,
  tx: DbTransaction
) {
  // Verify submitted row article codes against their original offload sources.
  // The client cannot redirect quantities from one imported article to another.
  if (body.requestedRows) {
    const matchedById = new Map(matched.map(({ source }) => [source.offloadItemId, source]));
    const lookupCache = new Map<string, Set<number>>();
    for (const row of body.requestedRows) {
      const code = row.code.trim().toUpperCase();
      let legal = lookupCache.get(code);
      if (!legal) {
        legal = new Set((await candidates(tx, companyId, row.code.trim())).map((item) => item.offloadItemId));
        lookupCache.set(code, legal);
      }
      let rowSupplierId: number | null = null;
      for (const allocation of row.allocations) {
        const source = matchedById.get(allocation.offloadItemId);
        if (!source || !legal.has(source.offloadItemId))
          throw new ReturnError(409, "RETURN_ARTICLE_SOURCE_MISMATCH", `Source does not belong to article ${row.code}`);
        if (rowSupplierId !== null && source.supplierId !== rowSupplierId)
          throw new ReturnError(
            409,
            "RETURN_ROW_SUPPLIER_MIXED",
            `One article row cannot return quantities to multiple suppliers (${row.code})`
          );
        rowSupplierId = source.supplierId;
      }
    }
  }
  const demand = new Map<string, Decimal>();
  for (const { source, qty } of matched) {
    const key = `${source.locationId}:${source.stockItemId}`;
    demand.set(key, (demand.get(key) ?? new Decimal(0)).add(qty));
  }
  // Lock the entire inventory demand set in a consistent global order
  // irrespective of which offload IDs a concurrent return happens to select.
  const orderedDemand = [...demand].sort(([left], [right]) => {
    const [ll, li] = left.split(":").map(Number);
    const [rl, ri] = right.split(":").map(Number);
    return ll - rl || li - ri;
  });
  return { orderedDemand };
}
