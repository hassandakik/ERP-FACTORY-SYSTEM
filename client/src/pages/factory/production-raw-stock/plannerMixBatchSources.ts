import { allocationForTons, type FixedProductionPlanRow } from "./fixedProductionPlannerCalculations";
import type { RawStockRow } from "./RawStockTable";
import type { OffloadSupplierOption } from "./offloadDialogTypes";

export interface PlannerMixSource {
  supplierId: number;
  supplierName: string;
  category: string;
  weightKg: string;
}

export type PlannerMixDraft =
  | { ok: true; tons: number; totalKg: number; totalCostUsd: number; costPerKgUsd: number; sources: PlannerMixSource[] }
  | { ok: false; reason: "allocation" }
  | { ok: false; reason: "shortage"; category: string; missingKg: number };

function planTargets(rows: FixedProductionPlanRow[], tons: number) {
  const total = Math.round(tons * 1_000_000);
  const targets = rows.map((row) => {
    const grams = allocationForTons(row.allocation20, tons) * 1000;
    const whole = Math.floor(grams);
    return { row, grams, whole, fraction: grams - whole };
  });
  if (
    !Number.isSafeInteger(total) ||
    total <= 0 ||
    targets.some((target) => !Number.isSafeInteger(target.whole) || target.whole < 0)
  )
    return null;
  const exact = targets.reduce((sum, target) => sum + target.grams, 0);
  // Split fractional grams without inventing extra kg on a deliberately unbalanced plan.
  if (Math.abs(exact - total) > 0.0001) return null;
  const extra = total - targets.reduce((sum, target) => sum + target.whole, 0);
  const priority = [...targets].sort((a, b) => b.fraction - a.fraction || a.row.id.localeCompare(b.row.id));
  for (const target of priority.slice(0, extra)) target.whole += 1;
  return { targets, total };
}

function collectStock(raw: RawStockRow[], suppliers: OffloadSupplierOption[]) {
  const names = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
  const grouped = new Map<number, { id: number; categoryId: string; name: string; grams: number; rate: number }>();
  for (const row of raw) {
    if (row.supplierId === null) continue;
    const supplier = names.get(row.supplierId);
    if (!supplier) continue;
    const available = row.freeKg ?? row.remainingKg;
    if (!available.trim()) continue;
    const grams = Math.round(Number(available) * 1000);
    if (!Number.isSafeInteger(grams)) continue;
    const categoryId = `cat:${row.categoryId ?? supplier.supplierCategoryId ?? "uncategorized"}`;
    const current = grouped.get(supplier.id) ?? { id: supplier.id, categoryId, name: supplier.name, grams: 0, rate: 0 };
    current.grams += grams;
    // Inconsistent category data must never let a supplier fill both origins.
    current.categoryId = current.categoryId === categoryId ? categoryId : "";
    current.rate = Math.max(current.rate, Number(row.costPerKgUsd) || 0);
    grouped.set(supplier.id, current);
  }
  return [...grouped.values()]
    .filter((row) => row.categoryId && row.grams > 0 && Number.isFinite(row.rate) && row.rate > 0)
    .sort((a, b) => b.grams - a.grams || a.id - b.id);
}

export function buildPlannerMixDraft(
  rows: FixedProductionPlanRow[],
  tons: number,
  raw: RawStockRow[],
  suppliers: OffloadSupplierOption[]
): PlannerMixDraft {
  const plan = planTargets(rows, tons);
  if (!plan) return { ok: false, reason: "allocation" };
  const stock = collectStock(raw, suppliers);
  const sources: PlannerMixSource[] = [];
  let totalCostUsd = 0;
  for (const { row, whole } of plan.targets) {
    let remaining = whole;
    for (const supplier of stock) {
      if (supplier.categoryId !== row.id || remaining === 0) continue;
      const take = Math.min(supplier.grams, remaining);
      if (take <= 0) continue;
      sources.push({
        supplierId: supplier.id,
        supplierName: supplier.name,
        category: row.name,
        weightKg: String(take / 1000),
      });
      totalCostUsd += (take / 1000) * supplier.rate;
      supplier.grams -= take;
      remaining -= take;
    }
    if (remaining > 0) return { ok: false, reason: "shortage", category: row.name, missingKg: remaining / 1000 };
  }
  const totalKg = plan.total / 1000;
  return { ok: true, tons, totalKg, totalCostUsd, costPerKgUsd: totalCostUsd / totalKg, sources };
}
