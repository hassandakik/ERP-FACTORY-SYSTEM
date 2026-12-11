import { and, eq, sql } from "drizzle-orm";
import { vouchers, type Voucher } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";

/**
 * Lock and read one company-owned voucher in the caller's transaction.
 * The caller owns authorization, transaction scope, and correction policy.
 * Never lock another company's voucher or silently fall back to an unscoped read.
 */
export async function readCompanyVoucherForUpdate(
  tx: DbTransaction,
  companyId: number,
  voucherId: number
): Promise<Voucher | null> {
  const locked = resultRows(
    await tx.execute(sql`SELECT id FROM vouchers WHERE id = ${voucherId} AND company_id = ${companyId} FOR UPDATE`)
  );
  if (!locked.length) return null;

  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .limit(1);
  return voucher && voucher.id === voucherId && voucher.companyId === companyId ? voucher : null;
}
