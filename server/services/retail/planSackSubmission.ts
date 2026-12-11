import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import { db } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { pendingSackStoredMetadata } from "./retail-sack-custody/retailPendingSackService";
import { allocateRetailSackCost } from "./retail-sack-custody/retailSackCostAllocation.mjs";
import { z } from "zod";

export const submitSackInputSchema = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  allocationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  confirmPhysicalCount: z.literal(true),
});
/** Keep submission disabled until all stock writers respect receiving batches. */
export const sackSubmissionEnabled = () => process.env.RETAIL_SACK_SUBMISSION_ENABLED === "true";

export function planSackSubmission(companyId: number, sackId: number, raw: unknown) {
  const meta = pendingSackStoredMetadata.parse(raw);
  const allocation = allocateRetailSackCost(meta.baseTotal, meta.contents);
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        companyId,
        sackId,
        version: meta.version,
        locationId: meta.locationId,
        supplierId: meta.supplierId,
        voucherId: meta.voucherId,
        pendingAccountId: meta.pendingAccountId,
        baseTotal: meta.baseTotal,
        contents: meta.contents,
        allocation,
      })
    )
    .digest("hex");
  const average = new MoneyDecimal(allocation.totalCost).div(allocation.quantity).toFixed(6);
  return {
    version: meta.version,
    fingerprint,
    locationId: meta.locationId,
    baseTotal: allocation.totalCost,
    quantity: allocation.quantity,
    itemRows: allocation.lines.length,
    averageCost: average,
    ledgerValue: new MoneyDecimal(allocation.totalCost).toFixed(2),
    allocation,
  };
}

/** Read-only review of the saved pending sack. No barcode, catalog or financial writes. */
export async function previewSackSubmission(companyId: number, sackId: number) {
  const [record] = await db
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, sackId),
        eq(retailStockOperations.operationType, "pending_sack")
      )
    )
    .limit(1);
  if (!record) throw Error("Pending sack not found");
  return planSackSubmission(companyId, sackId, record.metadata);
}
