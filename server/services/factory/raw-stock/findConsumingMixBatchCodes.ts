import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../../db";

export const REVERSAL_STATUS_MESSAGE = "Only OFFLOADED or PARTIALLY_RECEIVED containers can be reversed";

export const REVERSAL_SUCCESS_MESSAGE = "Offload reversed successfully. Container is back to its previous status.";

export function isReversibleStatus(status: string | null | undefined): boolean {
  return status === "OFFLOADED" || status === "PARTIALLY_RECEIVED";
}

/** Carries the caller's status through the reversal so the error can be typed. */
export class ReverseOffloadError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "ReverseOffloadError";
  }
}

export type ReverseOffloadOutcome = { message: string; containerStatus: string | null };

export function consumingMixBatchMessage(codes: string[]): string {
  return `Cannot reverse offload: stock from this container has already been consumed in mix batch(es) ${codes.join(", ")}. Remove it from those batches first before reversing.`;
}

/**
 * Batch codes that have already consumed this container's raw stock in
 * production. Run against the same executor as the reversal so the check inside
 * the transaction sees what the reversal is about to undo.
 */
export async function findConsumingMixBatchCodes(
  executor: DatabaseOrTransaction,
  companyId: number,
  containerId: number
): Promise<string[]> {
  const mixSourceLinks = await executor
    .select({ mixBatchId: factoryMixBatchSources.mixBatchId })
    .from(factoryMixBatchSources)
    .where(eq(factoryMixBatchSources.containerId, containerId));

  if (mixSourceLinks.length === 0) return [];

  const linkedBatchIds = [...new Set(mixSourceLinks.map((link) => link.mixBatchId))];
  const usedBatches = await executor
    .select({ batchCode: factoryMixBatches.batchCode })
    .from(factoryMixBatches)
    .where(
      and(
        eq(factoryMixBatches.companyId, companyId),
        inArray(factoryMixBatches.id, linkedBatchIds),
        sql`${factoryMixBatches.usedKg}::numeric > 0`,
        // A soft-deleted batch no longer holds live production usage — its
        // consumption of this container's stock was already reversed by the
        // delete route (factoryMixBatchRoutes.ts). Without this filter, a
        // deleted batch's stale, never-reset usedKg field permanently blocks
        // reversing the offload even though nothing is actually consuming the
        // stock anymore.
        isNull(factoryMixBatches.deletedAt)
      )
    );

  return usedBatches.map((batch) => batch.batchCode);
}
