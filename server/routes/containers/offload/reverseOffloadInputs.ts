import Decimal from "decimal.js";
import type { Request } from "express";
import type { ContainerOffload, poLineItems } from "@shared/schema";
import { buildItemMap, ContainerOffloadLifecycleError } from "../../../services/containers/offload-lifecycle/types";
import { OffloadLinkedSupplierReturnError } from "../../../services/containers/offload-lifecycle/assertNoLinkedSupplierReturnsTx";

// Values and guards used by POST /api/containers/:id/reverse-offload.

/** The date the offload is booked at, before the reversal clears it (wave 15, C1). */
export function bookedOffloadDate(
  container: { offloadDate: string | null },
  offloadRecord: Pick<ContainerOffload, "offloadedAt">
): string | null {
  return (
    container.offloadDate ??
    (offloadRecord.offloadedAt ? new Date(offloadRecord.offloadedAt).toISOString().slice(0, 10) : null)
  );
}

/** Unit cost of a reversed line: its value over its quantity, never negative; zero for a zero quantity. */
export function reverseUnitCost(value: Decimal, quantity: Decimal): string {
  return quantity.isZero() ? "0" : Decimal.max(value.dividedBy(quantity), 0).toDecimalPlaces(6).toString();
}

/** The session actor recorded on each reversal stock movement. */
export function reverseOffloadActor(req: Request, containerNumber: string) {
  return {
    userId: req.session.userId,
    username: req.session.username,
    reason: `Reverse offload for container ${containerNumber}`,
  };
}

/** Per stock item totals of the PO lines, for a legacy offload that stored no items. */
export function legacyReverseItemMap(
  allLineItems: Pick<typeof poLineItems.$inferSelect, "stockItemId" | "quantity" | "rate">[]
) {
  return buildItemMap(
    allLineItems
      .filter((item) => item.stockItemId)
      .map((item) => ({ stockItemId: item.stockItemId, quantity: item.quantity, rate: item.rate }))
  );
}

/** A legacy line's value: its weighted PO value plus the per-bale additional cost. */
export function legacyEstimatedValue(
  data: { weightedRateSum: Decimal; totalQuantity: Decimal },
  additionalCostPerBale: Decimal
): Decimal {
  return data.weightedRateSum.plus(data.totalQuantity.times(additionalCostPerBale)).toDecimalPlaces(2);
}

/** A lifecycle or linked-supplier-return refusal, answered with its own status and code. */
export function reverseOffloadRefusal(
  error: unknown
): ContainerOffloadLifecycleError | OffloadLinkedSupplierReturnError | null {
  if (error instanceof ContainerOffloadLifecycleError) return error;
  if (error instanceof OffloadLinkedSupplierReturnError) return error;
  return null;
}
