import type { CanonicalContainer } from "../types";
import { type SupplierEvent } from "../types";
import { AdjustmentEvent, BatchConsumptionEvent, ContainerReceiptEvent } from "./events";
import { SupplierTimelineResult } from "./timeline";

export function validateAdjustments(
  unclassifiedAdjustmentSupplierIds: Set<number>,
  supplierId: number,
  timeline: SupplierTimelineResult,
  timelineResults: SupplierTimelineResult[],
  allExpectedRatesAtBatch: Map<string, number>
) {
  if (
    unclassifiedAdjustmentSupplierIds.has(supplierId) &&
    !timeline.reasons.includes("ADJUSTMENT_VALUATION_UNCLASSIFIED")
  ) {
    timeline.reasons.push("ADJUSTMENT_VALUATION_UNCLASSIFIED");
    timeline.safeToRepair = false;
  }
  timelineResults.push(timeline);
  for (const [batchId, rate] of timeline.expectedRateAtBatch) {
    allExpectedRatesAtBatch.set(`${supplierId}:${batchId}`, rate);
  }
}

export function collectSupplierEvents(
  receiptsBySupplier: Map<number, ContainerReceiptEvent[]>,
  supplierId: number,
  adjustmentsBySupplier: Map<number, AdjustmentEvent[]>,
  consumptionBySupplier: Map<number, BatchConsumptionEvent[]>
) {
  const allEvents: SupplierEvent[] = [];
  for (const event of receiptsBySupplier.get(supplierId) ?? []) {
    allEvents.push({
      kind: "RECEIPT",
      effectiveDate: event.effectiveDate,
      createdAt: event.createdAt,
      stableId: event.stableId,
      containerId: event.containerId,
      canonicalRateUsd: event.canonicalRateUsd,
      receiptKg: event.receiptKg,
    });
  }
  for (const event of adjustmentsBySupplier.get(supplierId) ?? []) {
    allEvents.push({
      kind: event.kind,
      effectiveDate: event.effectiveDate,
      createdAt: event.createdAt,
      stableId: event.stableId,
      adjustKg: event.adjustKg,
      costPerKgUsd: event.costPerKgUsd,
      valuationBasis: event.valuationBasis,
      removeKg: event.kind === "ADD_ADJUSTMENT" ? undefined : event.adjustKg,
    });
  }
  for (const event of consumptionBySupplier.get(supplierId) ?? []) {
    allEvents.push({
      kind: "BATCH_CONSUMPTION",
      effectiveDate: event.effectiveDate,
      createdAt: event.createdAt,
      stableId: event.stableId,
      batchId: event.batchId,
      batchCode: event.batchCode,
      consumptionKg: event.consumptionKg,
      sourceIds: event.sourceIds,
    });
  }
  return allEvents;
}

export function indexReceipts(
  receiptEvents: ContainerReceiptEvent[],
  adjustmentEventsAll: AdjustmentEvent[],
  consumptionEvents: BatchConsumptionEvent[]
) {
  const receiptsBySupplier = new Map<number, ContainerReceiptEvent[]>();
  for (const event of receiptEvents) {
    if (event.supplierId == null) continue;
    const values = receiptsBySupplier.get(event.supplierId) ?? [];
    values.push(event);
    receiptsBySupplier.set(event.supplierId, values);
  }
  const adjustmentsBySupplier = new Map<number, AdjustmentEvent[]>();
  for (const event of adjustmentEventsAll) {
    const values = adjustmentsBySupplier.get(event.supplierId) ?? [];
    values.push(event);
    adjustmentsBySupplier.set(event.supplierId, values);
  }
  const consumptionBySupplier = new Map<number, BatchConsumptionEvent[]>();
  for (const event of consumptionEvents) {
    const values = consumptionBySupplier.get(event.supplierId) ?? [];
    values.push(event);
    consumptionBySupplier.set(event.supplierId, values);
  }
  return { receiptsBySupplier, adjustmentsBySupplier, consumptionBySupplier };
}

export function indexContainerRates(canonicals: CanonicalContainer[]) {
  const canonicalRateByContainer = new Map<number, number>();
  for (const canonical of canonicals) {
    if (!canonical.fxUnresolved)
      canonicalRateByContainer.set(canonical.universe.container.id, canonical.canonicalCostPerKgUsd);
  }

  const supplierIds = new Set<number>();
  for (const canonical of canonicals) {
    if (canonical.universe.container.supplierId) supplierIds.add(canonical.universe.container.supplierId);
  }
  return { canonicalRateByContainer, supplierIds };
}
