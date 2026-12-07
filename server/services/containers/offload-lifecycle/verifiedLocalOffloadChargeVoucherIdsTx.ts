import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { accountingPostingRequests, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { ContainerOffloadLifecycleError } from "./types";
import { verifiedLocalOffloadChargeIdentity,reconcileVerifiedLocalOffloadChargeIds } from "./verifiedLocalOffloadChargeIdentity";

/** New verified Factory receipts use deterministic offload-charge posting
 * identities. Never retire an old parent JV or use a description substring.
 * Missing durable provenance for an exact local family is a reconciliation hold. */
export async function verifiedLocalOffloadChargeVoucherIdsTx(
  tx: DbTransaction, companyId: number, containerId: number, containerNumber: string
): Promise<number[]> {
  let identity:ReturnType<typeof verifiedLocalOffloadChargeIdentity>;
  try { identity=verifiedLocalOffloadChargeIdentity(companyId,containerId,containerNumber); }
  catch(error) { throw new ContainerOffloadLifecycleError((error as Error).message,409,"PROPERTIES_RECEIPT_HELD"); }
  const {prefix,numbers,additionalPattern}=identity;
  const rows = await tx.select({id:vouchers.id,sourceId:accountingPostingRequests.sourceId})
    .from(accountingPostingRequests)
    .innerJoin(vouchers,and(eq(vouchers.id,accountingPostingRequests.voucherId),eq(vouchers.companyId,accountingPostingRequests.companyId)))
    .where(and(eq(accountingPostingRequests.companyId,companyId),
      eq(accountingPostingRequests.sourceType,"container-offload-charge"),
      sql`left(${accountingPostingRequests.sourceId},length(${prefix}))=${prefix}`,
      isNull(vouchers.deletedAt)));
  const exactFamily = await tx.select({id:vouchers.id}).from(vouchers)
    .where(and(eq(vouchers.companyId,companyId),isNull(vouchers.deletedAt),
      or(inArray(vouchers.voucherNumber,numbers),sql`${vouchers.voucherNumber} ~ ${additionalPattern}`)));
  try { return reconcileVerifiedLocalOffloadChargeIds(prefix,rows,exactFamily.map(row=>row.id)); }
  catch(error) { throw new ContainerOffloadLifecycleError((error as Error).message,409,"PROPERTIES_RECEIPT_HELD"); }
}
