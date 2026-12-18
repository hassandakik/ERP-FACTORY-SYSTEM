// Extracted from ./rawStockReceiptRoutes.ts to keep that module under the source-size cap.
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { sumMoney, toMoney } from "../../../lib/money";
import { ZERO } from "./rawStockReceiptRoutesTypes";
import { loadRawStockSupplierMap } from "./loadRawStockSupplierMap";
import { mergeRawStockAdjustments } from "./mergeRawStockAdjustments";

type ReservedBySupplierId = Awaited<ReturnType<typeof mergeRawStockAdjustments>>["reservedBySupplierId"];

function groupRowsBySupplier<T extends { supplierId?: number | null }>(aggregated: T[]): Map<number, T[]> {
  const rowsBySupplierId = new Map<number, T[]>();
  for (const row of aggregated) {
    if (row.supplierId) {
      let supplierRows = rowsBySupplierId.get(row.supplierId);
      if (!supplierRows) {
        supplierRows = [];
        rowsBySupplierId.set(row.supplierId, supplierRows);
      }
      supplierRows.push(row);
    }
  }
  return rowsBySupplierId;
}

function distributeReservedKg<
  T extends { supplierId?: number | null; remainingKg: string; reservedKg: string; freeKg: string },
>(aggregated: T[], reservedBySupplierId: ReservedBySupplierId): void {
  // Distribute reserved kg across rows for the same supplier proportionally.
  // A supplier may have multiple rows (e.g. OPENING_BALANCE + MANUAL) — the total
  // reserved amount is shared across those rows so free kg remains correct.
  const rowsBySupplierId = groupRowsBySupplier(aggregated);
  for (const [suppId, rows] of rowsBySupplierId) {
    // Model A: creating/editing/topping-up a mix batch already increments
    // factoryRawStock.usedKg (and factoryMixBatches.usedKg) via FIFO at the moment
    // the batch is created — see factoryMixBatchRoutes.ts. That consumption is
    // therefore already reflected in remainingKg (received - used) above.
    // reservedKg (active, non-CLOSED/COMPLETED batch source weight) is purely
    // informational here — showing how much of the already-deducted usedKg is
    // still "in an open batch" versus fully consumed — and must NOT be subtracted
    // again from freeKg, or the same kilograms are deducted twice.
    const reserved = reservedBySupplierId.get(suppId) ?? ZERO;
    const totalRemaining = sumMoney(rows.map((r) => r.remainingKg));
    if (rows.length === 1) {
      rows[0].reservedKg = reserved.toFixed(3);
      rows[0].freeKg = totalRemaining.toFixed(3);
    } else {
      // Proportional distribution across multiple rows
      for (const row of rows) {
        const rem = toMoney(row.remainingKg);
        const proportion = totalRemaining.gt(0) ? rem.div(totalRemaining) : ZERO;
        row.reservedKg = reserved.times(proportion).toFixed(3);
        row.freeKg = rem.toFixed(3);
      }
    }
  }
}

export function registerRawStockListRoute(app: Express) {
  app.get("/api/factory/raw-stock", requireAuth, async (req: Request, res: Response) => {
    try {
      const rawStockSupplierMap = await loadRawStockSupplierMap(req, res);
      if (rawStockSupplierMap.done) return rawStockSupplierMap.value;
      const { companyId, supplierCategoryMap, supplierLockedRateMap, results, supplierMap } = rawStockSupplierMap;

      const rawStockAdjustments = await mergeRawStockAdjustments({
        companyId,
        supplierMap,
        supplierCategoryMap,
        results,
      });
      const { usedValueBySupplierId, reservedBySupplierId } = rawStockAdjustments;

      // Build aggregated rows (reservedKg / freeKg will be fixed below for multi-row suppliers)
      const aggregated = Array.from(supplierMap.values()).map((s) => {
        const remainingKg = s._totalReceived.minus(s._totalUsed);
        // For a REAL supplier, the displayed rate is ALWAYS the persisted locked rate —
        // never a recomputed receipt-weighted or remaining-value-derived figure. Only
        // an actual offload / opening balance / explicit correction can move it.
        // Standalone MANUAL materials (no supplierId) have no locked rate to read, so
        // they keep their own tracked blended-average cost.
        const lockedRateUsd = s.supplierId ? (supplierLockedRateMap.get(s.supplierId) ?? ZERO) : null;
        const avgCostPerKg = lockedRateUsd !== null ? lockedRateUsd : s._avgCostPerKg;
        const avgCostPerKgUsd = lockedRateUsd !== null ? lockedRateUsd : s._avgCostPerKgUsd;
        return {
          supplierName: s.supplierName,
          supplierId: s.supplierId,
          categoryId: s.categoryId ?? null,
          categoryName: s.categoryName ?? null,
          sourceType: s.sourceType,
          currencyCode: s.currencyCode,
          receivedKg: s._totalReceived.toFixed(3),
          usedKg: s._totalUsed.toFixed(3),
          remainingKg: remainingKg.toFixed(3),
          reservedKg: "0.000",
          freeKg: "0.000",
          costPerKg: avgCostPerKg.toFixed(6),
          costPerKgUsd: avgCostPerKgUsd.toFixed(6),
          // Value is set below, AFTER freeKg is computed: for real suppliers it's
          // freeKg × locked rate (spec-mandated formula); MANUAL materials keep the
          // tracked remaining cost basis since they have no locked rate.
          valueRemaining: (lockedRateUsd !== null ? ZERO : s._remainingValueLocal).toFixed(2),
          valueRemainingUsd: (lockedRateUsd !== null ? ZERO : s._remainingValueUsd).toFixed(2),
          _isLockedRateSupplier: lockedRateUsd !== null,
          _lockedRateUsd: lockedRateUsd,
          lastOffloaded: s.lastOffloaded,
          adjustmentIds: s._adjustmentIds || [],
        };
      });

      distributeReservedKg(aggregated, reservedBySupplierId);

      // Spec-mandated formula for suppliers with a locked rate: displayed value is
      // ALWAYS freeKg × lockedRateUsd, computed only now that freeKg is final —
      // never remaining-value-basis or received-weighted derivations. This keeps
      // the Raw Materials table, category totals, KPIs, and the mix-batch dialog
      // (which reads this same endpoint) numerically consistent by construction.
      const responseRows = aggregated.map((row) => {
        const freeKg = toMoney(row.freeKg);
        const lockedValue = freeKg.times(row._lockedRateUsd ?? ZERO).toFixed(2);
        // Total consumed value at each source's own recorded (locked-at-creation) rate —
        // NOT a blended-rate × total-used-kg guess. See usedValueRows above.
        const usedValueUsd = ((row.supplierId ? usedValueBySupplierId.get(row.supplierId) : undefined) ?? ZERO).toFixed(
          2
        );
        const { _isLockedRateSupplier: _locked, _lockedRateUsd: _rate, ...rest } = row;
        return {
          ...rest,
          valueRemaining: _locked ? lockedValue : row.valueRemaining,
          valueRemainingUsd: _locked ? lockedValue : row.valueRemainingUsd,
          usedValueUsd,
        };
      });

      res.json(responseRows);
    } catch (error: unknown) {
      logger.error("Error fetching factory raw stock:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
