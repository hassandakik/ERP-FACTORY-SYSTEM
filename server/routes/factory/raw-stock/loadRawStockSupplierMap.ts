// Extracted from ./registerRawStockListRoute.ts
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import type { Request, Response } from "express";
import { db } from "../../../db";
import { getLockedSupplierRate } from "../../../services/factory/rawStockLockedRate";
import { factoryContainers, factoryRawStock, factorySupplierCategories, factorySuppliers } from "@shared/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { toMoney } from "../../../lib/money";
import { ZERO, amountOrZero, type SupplierStock } from "./rawStockReceiptRoutesTypes";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export async function loadRawStockSupplierMap(req: Request, res: Response) {
  const companyId = getCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  // Pre-fetch all suppliers with their category info for this company
  const supplierRows = await db
    .select({
      id: factorySuppliers.id,
      supplierCategoryId: factorySuppliers.supplierCategoryId,
      categoryName: factorySupplierCategories.name,
      currentRawMaterialCostPerKgUsd: factorySuppliers.currentRawMaterialCostPerKgUsd,
    })
    .from(factorySuppliers)
    .leftJoin(factorySupplierCategories, eq(factorySuppliers.supplierCategoryId, factorySupplierCategories.id))
    .where(eq(factorySuppliers.companyId, companyId));
  const supplierCategoryMap = new Map<number, { categoryId: number | null; categoryName: string | null }>();
  // Authoritative locked rate (USD) per supplier — the single source of truth for
  // display everywhere. Never recomputed here from receipt history. For a supplier
  // whose locked rate has never been established (persisted column still NULL — e.g.
  // pre-dates the migration/backfill, or its container rows were seeded directly
  // rather than through a real offload), fall through to the SAME one-time lazy
  // derive-and-persist helper every other read path uses, so this endpoint can never
  // disagree with getLockedSupplierRate (used by the offload/mix-batch/diagnostic
  // code) about what a supplier's rate is.
  const supplierLockedRateMap = new Map<number, Decimal>();
  for (const s of supplierRows) {
    const buildSetInput = () => ({
      categoryId: s.supplierCategoryId ?? null,
      categoryName: s.categoryName ?? null,
    });
    supplierCategoryMap.set(s.id, buildSetInput());
    const persisted = s.currentRawMaterialCostPerKgUsd;
    if (persisted !== null && persisted !== undefined) {
      supplierLockedRateMap.set(s.id, amountOrZero(persisted));
    } else {
      try {
        supplierLockedRateMap.set(s.id, toMoney(await getLockedSupplierRate(db, companyId, s.id)));
      } catch (rateErr: unknown) {
        logger.error(`[raw-stock] getLockedSupplierRate failed for supplier ${s.id}:`, {
          error: getErrorMessage(rateErr),
        });
        supplierLockedRateMap.set(s.id, ZERO);
      }
    }
  }
  const results = await db
    .select({
      id: factoryRawStock.id,
      companyId: factoryRawStock.companyId,
      containerId: factoryRawStock.containerId,
      receivedKg: factoryRawStock.receivedKg,
      usedKg: factoryRawStock.usedKg,
      costPerKg: factoryRawStock.costPerKg,
      costPerKgUsd: factoryRawStock.costPerKgUsd,
      offloadedAt: factoryRawStock.offloadedAt,
      createdAt: factoryRawStock.createdAt,
      containerNumber: factoryContainers.containerNumber,
      supplierId: factoryContainers.supplierId,
      supplierName: factorySuppliers.name,
      origin: factoryContainers.origin,
      containerStatus: factoryContainers.status,
      currencyCode: factoryContainers.currencyCode,
    })
    .from(factoryRawStock)
    .innerJoin(factoryContainers, eq(factoryRawStock.containerId, factoryContainers.id))
    .leftJoin(factorySuppliers, eq(factoryContainers.supplierId, factorySuppliers.id))
    .where(
      and(
        eq(factoryRawStock.companyId, companyId),
        sql`${factoryContainers.status} != 'DELETED'`,
        isNull(factoryRawStock.deletedAt),
        isNull(factoryContainers.deletedAt)
      )
    );

  const supplierMap = new Map<string, SupplierStock>();
  for (const r of results) {
    const isOB = r.containerStatus === "OPENING_BALANCE";
    // Always merge by supplier — one row per supplier regardless of OB vs Container
    const key = r.supplierId ? `supplier-${r.supplierId}` : r.supplierName || `unknown-${r.containerId}`;
    const received = amountOrZero(r.receivedKg);
    const used = amountOrZero(r.usedKg);
    const costPerKg = amountOrZero(r.costPerKg);
    const storedCostPerKgUsd = amountOrZero(r.costPerKgUsd);
    const costPerKgUsd = storedCostPerKgUsd.isZero() ? costPerKg : storedCostPerKgUsd;
    // Each raw-stock row is one specific container/source with its own cost/kg and its
    // own usedKg (usage is already attributed to the exact container it was drawn from
    // via factoryMixBatchSources). The remaining VALUE of this row is therefore
    // (received - used) * this row's own cost/kg — never a blended average of every
    // container's received cost re-applied across the supplier's total remaining kg.
    // Averaging received cost first and multiplying by remaining kg afterwards silently
    // misattributes the cost of whatever was actually used to every other container in
    // the blend, inflating (or deflating) the remaining stock value.
    const rowRemainingKg = received.minus(used);
    const rowRemainingValueLocal = rowRemainingKg.times(costPerKg);
    const rowRemainingValueUsd = rowRemainingKg.times(costPerKgUsd);
    // The displayed "rate" (cost/kg) is a separate concept from remaining value: it's
    // the going purchase rate for this supplier's material, weighted by everything ever
    // RECEIVED. It should only move when a new container/receipt is added, never when
    // existing stock is consumed in a mix batch — so it's tracked independently of usage.
    const existing = supplierMap.get(key);
    const updateSupplierMap = () => {
      if (existing) {
        accumulatePreviousCost(existing, received, costPerKg, costPerKgUsd, used);
        existing._remainingValueLocal = existing._remainingValueLocal.plus(rowRemainingValueLocal);
        existing._remainingValueUsd = existing._remainingValueUsd.plus(rowRemainingValueUsd);
        if (new Date(r.offloadedAt) > new Date(existing.lastOffloaded as string)) {
          existing.lastOffloaded = r.offloadedAt;
        }
        // If any container for this supplier is not OB, show as Container
        if (!isOB) existing.sourceType = "CONTAINER";
      } else {
        const catInfo = r.supplierId
          ? supplierCategoryMap.get(r.supplierId) || { categoryId: null, categoryName: null }
          : { categoryId: null, categoryName: null };
        supplierMap.set(key, {
          supplierName: r.supplierName || "Unknown",
          supplierId: r.supplierId,
          categoryId: catInfo.categoryId,
          categoryName: catInfo.categoryName,
          sourceType: isOB ? "OPENING_BALANCE" : "CONTAINER",
          currencyCode: r.currencyCode || "USD",
          _totalReceived: received,
          _totalUsed: used,
          _avgCostPerKg: costPerKg,
          _avgCostPerKgUsd: costPerKgUsd,
          _remainingValueLocal: rowRemainingValueLocal,
          _remainingValueUsd: rowRemainingValueUsd,
          lastOffloaded: r.offloadedAt,
        });
      }
    };
    updateSupplierMap();
  }
  return { done: false as const, companyId, supplierCategoryMap, supplierLockedRateMap, results, supplierMap };
}

function accumulatePreviousCost(
  existing: SupplierStock,
  received: Decimal,
  costPerKg: Decimal,
  costPerKgUsd: Decimal,
  used: Decimal
) {
  const prevTotalCost = existing._totalReceived.times(existing._avgCostPerKg);
  const newTotalCost = received.times(costPerKg);
  const prevTotalCostUsd = existing._totalReceived.times(existing._avgCostPerKgUsd);
  const newTotalCostUsd = received.times(costPerKgUsd);
  existing._totalReceived = existing._totalReceived.plus(received);
  existing._totalUsed = existing._totalUsed.plus(used);
  existing._avgCostPerKg = existing._totalReceived.gt(0)
    ? prevTotalCost.plus(newTotalCost).div(existing._totalReceived)
    : ZERO;
  existing._avgCostPerKgUsd = existing._totalReceived.gt(0)
    ? prevTotalCostUsd.plus(newTotalCostUsd).div(existing._totalReceived)
    : ZERO;
}

function getCompanyId(req: Request) {
  return resolveActiveCompanyId(req);
}
