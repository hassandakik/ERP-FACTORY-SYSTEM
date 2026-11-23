// Extracted from ./container-plan-optimizer.ts
import { type OptimizerDemandRow, type OptimizerStockRow } from "@shared/containerOptimizer";
import { loadContainerPlannerSource } from "./container-planner-source";

/**
 * Turns the Phase 2 stock picture into optimizer input, applying the same
 * garbage/wipers exclusion the planner uses.
 */
export function toOptimizerStock(
  rows: Awaited<ReturnType<typeof loadContainerPlannerSource>>,
  includeGarbageWipers: boolean
): OptimizerStockRow[] {
  return rows
    .filter((row) => includeGarbageWipers || row.isGarbageOrWipers !== true)
    .map((row) => ({
      articleCode: row.articleCode,
      productName: row.productName,
      availableQty: Math.max(0, Math.trunc(row.freeToPromise)),
    }))
    .filter((row) => row.availableQty > 0);
}

/**
 * Committed stock is excluded from free-to-promise, so serving open orders from
 * the same pool would double-count it. `includeCommittedDemand` adds the
 * committed quantities back so the optimizer can lay out order containers too.
 */
export function withCommittedStock(stock: OptimizerStockRow[], demand: OptimizerDemandRow[]): OptimizerStockRow[] {
  const merged = new Map(stock.map((row) => [row.articleCode, { ...row }]));
  for (const row of demand) {
    const existing = merged.get(row.articleCode);
    if (existing) {
      existing.availableQty += row.demandQty;
    } else {
      merged.set(row.articleCode, {
        articleCode: row.articleCode,
        productName: row.productName,
        availableQty: row.demandQty,
      });
    }
  }
  return Array.from(merged.values());
}
