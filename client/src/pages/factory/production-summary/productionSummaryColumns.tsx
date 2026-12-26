import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { FactoryMixBatch } from "@shared/schema";
import { type RawStockRow } from "./ProductionSummaryHelpers";
import { factoryProductionText } from "@/i18n/catalog/factory-production";
export const batchColumns = defineLoadedTableColumns(
  ["batch", "total", "used", "remaining", "utilization"] as const,
  labelSet(
    {
      batch: "factory-production.batch2",
      total: "factory-production.totalKg2",
      used: "factory-production.usedKg",
      remaining: "factory-production.remainingKg",
      utilization: "factory-production.utilization2",
    },
    factoryProductionText
  ),
  { batch: "text", total: "number", used: "number", remaining: "number", utilization: "number" },
  {
    batch: (r: FactoryMixBatch) => r.name || r.batchCode,
    total: (r: FactoryMixBatch) => String(Number(r.totalWeightKg || 0)),
    used: (r: FactoryMixBatch) => String(Number(r.usedKg || 0)),
    remaining: (r: FactoryMixBatch) => String(Number(r.totalWeightKg || 0) - Number(r.usedKg || 0)),
    utilization: (r: FactoryMixBatch) =>
      String(
        Number(r.totalWeightKg || 0) > 0 ? Math.min((Number(r.usedKg || 0) / Number(r.totalWeightKg)) * 100, 100) : 0
      ),
  }
);
export const rawColumns = defineLoadedTableColumns(
  ["container", "received", "used", "remaining"] as const,
  labelSet(
    {
      container: "factory-production.supplierContainer",
      received: "factory-production.receivedKg",
      used: "factory-production.usedKg",
      remaining: "factory-production.remainingKg",
    },
    factoryProductionText
  ),
  { container: "text", received: "number", used: "number", remaining: "number" },
  {
    container: (r: RawStockRow) => r.containerNumber || r.supplierName || null,
    received: (r: RawStockRow) => String(Number(r.receivedKg || 0)),
    used: (r: RawStockRow) => String(Number(r.usedKg || 0)),
    remaining: (r: RawStockRow) => String(Number(r.remainingKg || 0)),
  }
);
