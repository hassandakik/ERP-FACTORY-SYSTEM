import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { accountingPostingRequests, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { ContainerOffloadLifecycleError } from "./types";

/** New verified Factory receipts use deterministic offload-charge posting
 * identities. Never retire an old parent JV or use a description substring.
 * Missing durable provenance for an exact local family is a reconciliation hold. */
export async function verifiedLocalOffloadChargeVoucherIdsTx(
  tx: DbTransaction, companyId: number, containerId: number, containerNumber: string
): Promise<number[]> {
  if (!/^FD-[1-9]\d*-[1-9]\d*-[1-9]\d*$/.test(containerNumber) ||
      !Number.isSafeInteger(companyId) || companyId <= 0 ||
      !Number.isSafeInteger(containerId) || containerId <= 0) {
    throw new ContainerOffloadLifecycleError("Invalid verified local offload identity",409,"PROPERTIES_RECEIPT_HELD");
  }
  const prefix = `${companyId}:${containerId}:`;
  const rows = await tx.select({id:vouchers.id,sourceId:accountingPostingRequests.sourceId})
    .from(accountingPostingRequests)
    .innerJoin(vouchers,and(eq(vouchers.id,accountingPostingRequests.voucherId),eq(vouchers.companyId,accountingPostingRequests.companyId)))
    .where(and(eq(accountingPostingRequests.companyId,companyId),
      eq(accountingPostingRequests.sourceType,"container-offload-charge"),
      sql`left(${accountingPostingRequests.sourceId},length(${prefix}))=${prefix}`,
      isNull(vouchers.deletedAt)));
  const known = new Set<number>();
  const phases = new Set<string>();
  for (const row of rows) {
    const phase = row.sourceId.slice(prefix.length);
    if (!/^(duties|office|transport|transfer|\d+:additional)$/.test(phase) || known.has(row.id) || phases.has(phase)) {
      throw new ContainerOffloadLifecycleError("Ambiguous local offload charge posting identity",409,"PROPERTIES_RECEIPT_HELD");
    }
    known.add(row.id);
    phases.add(phase);
  }

  const numbers = ["DUTY","OFFICE","TRANS","XFER"].map(p => `${p}-${containerNumber}-${containerId}`);
  const additionalPattern = `^CHG-${containerNumber}-${containerId}-[0-9]+$`;
  const exactFamily = await tx.select({id:vouchers.id}).from(vouchers)
    .where(and(eq(vouchers.companyId,companyId),isNull(vouchers.deletedAt),
      or(inArray(vouchers.voucherNumber,numbers),sql`${vouchers.voucherNumber} ~ ${additionalPattern}`)));
  if (exactFamily.some(row=>!known.has(row.id))) {
    throw new ContainerOffloadLifecycleError("Local offload charge is missing its durable posting identity",409,"PROPERTIES_RECEIPT_HELD");
  }
  return [...known].sort((a,b)=>a-b);
}
