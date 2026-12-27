// Extracted from ./physicalBaleDeletion.ts
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { customerOrderBales, customerOrders, factoryBales } from "@shared/schema";
import { valuedBalesCostTx } from "../../../services/factory/factoryStockValueEvents";
import { acquireProformaCapacityTransactionLock } from "../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { type PriorityScanTransaction } from "../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";

export interface PhysicalBaleDeletionArgs {
  companyId: number;
  baleIds: number[];
  actorId: string | null;
  actorName: string;
  reason: string;
}

/** A business rejection (nothing was changed); routes answer it with `status`. */
export class PhysicalBaleDeletionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 409
  ) {
    super(message);
    this.name = "PhysicalBaleDeletionError";
  }
}

/** Live loading links only: cancelled or soft-deleted orders no longer own the bale. */
export const liveOrderLink = (companyId: number) =>
  and(
    eq(customerOrders.companyId, companyId),
    ne(customerOrders.status, "CANCELLED"),
    isNull(customerOrders.deletedAt)
  );

export async function prepareBalesForPhysicalDeletionTx(args: PhysicalBaleDeletionArgs, tx: PriorityScanTransaction) {
  const { companyId, baleIds, actorId, actorName, reason } = args;
  if (
    !Array.isArray(baleIds) ||
    baleIds.length < 1 ||
    baleIds.some((id) => !Number.isSafeInteger(id) || id < 1) ||
    new Set(baleIds).size !== baleIds.length
  ) {
    throw new PhysicalBaleDeletionError("Provide unique positive bale IDs", 400);
  }
  const original = await tx
    .select()
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.id, baleIds)));
  if (
    original.length !== baleIds.length ||
    original.some((b) => !!b.deletedAt || b.status === "DELETED" || b.status === "REMOVED")
  ) {
    throw new PhysicalBaleDeletionError(
      "One or more bales do not exist, are already deleted, or belong to another company",
      404
    );
  }

  // Perpetual inventory (wave 11, kept by the accounting audit merge): the cost
  // of the valued bales removed is a write-off in the daily factory stock
  // journal. Measured before any bale is marked deleted; recorded in this
  // transaction, so a refused removal records nothing.
  const writtenOffCost = await valuedBalesCostTx(tx, companyId, baleIds);

  // Acquire all proforma locks in ascending order BEFORE any order or bale
  // row locks, regardless of which bale the caller listed first.
  const linkedOrders = await tx
    .select({
      orderId: customerOrderBales.orderId,
      proformaId: customerOrders.proformaIdUsed,
    })
    .from(customerOrderBales)
    .innerJoin(customerOrders, eq(customerOrders.id, customerOrderBales.orderId))
    .where(and(inArray(customerOrderBales.baleId, baleIds), liveOrderLink(companyId)));
  for (const proformaId of [
    ...new Set(linkedOrders.map((row) => row.proformaId).filter((id): id is number => id != null)),
  ].sort((a, b) => a - b)) {
    await acquireProformaCapacityTransactionLock(tx, { companyId, proformaId });
  }
  return { companyId, baleIds, actorId, actorName, reason, original, writtenOffCost };
}
