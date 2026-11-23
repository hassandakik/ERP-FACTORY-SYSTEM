// Extracted from ./bulk-settlement.ts
import type { Response } from "express";
import { db } from "../../../../db";
import { factoryFxAllocations } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../../lib/money";
import type { handlePostFactorySuppliersBrokerIdBulkFxSettlementStep1 } from "./handlePostFactorySuppliersBrokerIdBulkFxSettlementStep1";
import { addTo, ZERO } from "./handlePostFactorySuppliersBrokerIdBulkFxSettlementStep1";

export const TOLERANCE = new MoneyDecimal("0.001");

export async function handlePostFactorySuppliersBrokerIdBulkFxSettlementStep2(
  {
    allContainers,
    companyId,
    linkedSuppliers,
    fromCurrencyCode,
    paymentsBySupplier,
    fxOutBySupplier,
    order,
    total,
    fxRate,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handlePostFactorySuppliersBrokerIdBulkFxSettlementStep1>>, { done: false }>,
    | "allContainers"
    | "companyId"
    | "linkedSuppliers"
    | "fromCurrencyCode"
    | "paymentsBySupplier"
    | "fxOutBySupplier"
    | "order"
    | "total"
    | "fxRate"
  >,
  res: Response
) {
  // Previous container-level allocations (to avoid over-allocating)
  const allContainerIds = allContainers.map((c) => c.id);
  const prevAllocs =
    allContainerIds.length > 0
      ? await db
          .select({
            containerId: factoryFxAllocations.containerId,
            allocatedAmount: factoryFxAllocations.allocatedAmount,
          })
          .from(factoryFxAllocations)
          .where(
            and(
              eq(factoryFxAllocations.companyId, companyId),
              inArray(factoryFxAllocations.containerId, allContainerIds)
            )
          )
      : [];

  const prevAllocByContainer = new Map<number, Decimal>();
  for (const a of prevAllocs) addTo(prevAllocByContainer, a.containerId, toMoney(a.allocatedAmount));

  // Build per-supplier data: available balance + their containers
  const supplierData: Array<{
    supplierId: number;
    name: string;
    available: Decimal;
    containers: (typeof allContainers)[number][];
  }> = [];
  for (const sup of linkedSuppliers) {
    const supContainers = allContainers.filter((c) => c.supplierId === sup.id);
    const totalValue = supContainers.reduce((s, c) => {
      const kg = toMoney(c.actualReceivedKg || c.totalKg);
      const freight = toMoney(c.freight);
      // Use freightCurrencyCode directly (DB default is "USD", so AUD containers correctly separate USD freight)
      const containerCcy = c.currencyCode || fromCurrencyCode;
      const freightCc = c.freightCurrencyCode || containerCcy;
      // Commission accumulates under supplier (true broker balance model) — include in available for settlement
      const commAmt = toMoney(c.commissionAmount);
      const commCc = c.commissionCurrencyCode || containerCcy;
      return s
        .plus(kg.times(toMoney(c.ratePerKg)))
        .plus(freightCc === fromCurrencyCode ? freight : ZERO)
        .plus(commCc === fromCurrencyCode ? commAmt : ZERO);
    }, ZERO);
    const paid = paymentsBySupplier.get(sup.id) ?? ZERO;
    const fxOut = fxOutBySupplier.get(sup.id) ?? ZERO;
    const available = MoneyDecimal.max(ZERO, totalValue.minus(paid).minus(fxOut));
    if (available.greaterThan(TOLERANCE) && supContainers.length > 0) {
      supplierData.push({ supplierId: sup.id, name: sup.name, available, containers: supContainers });
    }
  }

  if (supplierData.length === 0)
    return {
      done: true as const,
      value: res
        .status(400)
        .json({ message: `No linked suppliers have an outstanding balance in ${fromCurrencyCode}` }),
    };

  // Sort suppliers by their oldest (or newest) container date
  supplierData.sort((a, b) => {
    const dateOf = (sd: typeof a) =>
      sd.containers.reduce<string | null>((best, c) => {
        const d: string = c.arrivalDate || c.createdAt.toISOString();
        if (!best) return d;
        return order === "newest" ? (new Date(d) > new Date(best) ? d : best) : new Date(d) < new Date(best) ? d : best;
      }, null);
    const da = dateOf(a),
      db2 = dateOf(b);
    if (!da) return 1;
    if (!db2) return -1;
    return order === "newest"
      ? new Date(db2).getTime() - new Date(da).getTime()
      : new Date(da).getTime() - new Date(db2).getTime();
  });

  // Greedy allocation: fill each supplier before moving to the next
  let rem = total;
  const allocations: Array<{
    supplierId: number;
    name: string;
    allocated: Decimal;
    toAmountUsd: Decimal;
    overpayment: Decimal;
    containers: (typeof allContainers)[number][];
  }> = [];
  for (const sd of supplierData) {
    if (rem.lessThanOrEqualTo(TOLERANCE)) break;
    const toAllocate = MoneyDecimal.min(rem, sd.available);
    if (toAllocate.lessThan(TOLERANCE)) continue;
    allocations.push({
      supplierId: sd.supplierId,
      name: sd.name,
      allocated: toAllocate,
      toAmountUsd: toAllocate.times(fxRate),
      overpayment: ZERO,
      containers: sd.containers,
    });
    rem = rem.minus(toAllocate);
  }

  if (allocations.length === 0)
    return { done: true as const, value: res.status(400).json({ message: "Could not allocate any amount" }) };
  return { done: false as const, prevAllocByContainer, rem, allocations };
}
