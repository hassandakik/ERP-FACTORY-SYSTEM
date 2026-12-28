import { retiredFactorySackExclusion } from "./verifiedRetiredFactorySack";
import { and, eq, inArray, sql } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { lockCompany } from "../../../lib/companyLocks";

/** All supplier receipts and Factory source reservations share this company lock.
 * Acquire it before taking a Factory order/dispatch/financial lock. */
export async function lockSackReceiptNamespaceTx(tx: DbTransaction, companyId: number) {
  await lockCompany(tx, "sackReceipts", companyId);
}

/** Match physical references only, never product names or invoice prices.
 * An empty reference cannot be matched and is handled by the existing legacy
 * import policy. A linked receipt must consume the source reservation instead. */
export async function assertSackReferenceUnclaimedTx(
  tx: DbTransaction,
  companyId: number,
  reference: string,
  direction: "reserve" | "ordinary-receipt",
  source?: { factoryCompanyId: number; baleId: number; financialId: number; revision: number }
) {
  const normalized = reference.trim().toLowerCase();
  if (!normalized) return;
  const types = direction === "reserve" ? ["supplier_purchase", "pending_sack"] : ["sack_source_reservation"];
  const [existing] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        inArray(retailStockOperations.operationType, types),
        retiredFactorySackExclusion(companyId, direction === "reserve" ? source : undefined),
        sql`NOT (${retailStockOperations.operationType}='pending_sack' AND ${retailStockOperations.metadata}->>'status'='reversed'
        AND ${retailStockOperations.metadata} ? 'tripCorrectionId')`,
        direction === "reserve"
          ? sql`lower(trim(${retailStockOperations.metadata}->>'sackReference')) = ${normalized}`
          : sql`lower(trim(${retailStockOperations.referenceId})) = ${normalized}`
      )
    )
    .limit(1);
  if (existing)
    throw new Error(
      direction === "reserve"
        ? "Factory bale reference already received through ordinary supplier import; reconcile the existing receipt"
        : "Factory bale reference already reserved; use the linked Retail sack workflow"
    );
}
