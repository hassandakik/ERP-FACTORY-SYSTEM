import { and, eq, sql } from "drizzle-orm";
import { spOffloadCharges } from "@shared/schema";
import type { RawQueryRow, DbTransaction } from "../../../db";
import { SpLifecycleError } from "../spLifecyclePolicy";

/**
 * Raw rows read by the Supplier Partner offload lifecycle.
 *
 * These queries use `SELECT *`, so each interface names only the columns this
 * module actually reads. `numeric` columns arrive as decimal strings and are
 * declared as such rather than assumed to be numbers.
 */
export interface SpOffloadRow {
  id: number;
  container_id: number;
  created_at: Date;
  voucher_id_stock: number | null;
  voucher_id_reversal: number | null;
}

export interface SpContainerRow {
  id: number;
  status: string;
  notes: string | null;
}

interface SpPrepaidChargeRow {
  id: number;
  amount_used_usd: string | null;
}

export interface VoucherIdRow {
  id: number;
  company_id: number;
}

/** Gives back what the offload used of each prepaid charge, and returns the offload's charges. */
export async function restorePrepaidChargesTx(tx: DbTransaction, companyId: number, offloadId: number) {
  const charges = await tx
    .select()
    .from(spOffloadCharges)
    .where(and(eq(spOffloadCharges.companyId, companyId), eq(spOffloadCharges.offloadId, offloadId)));
  for (const charge of charges) {
    const matchesChargePrepaidUsedCharge = () => charge.chargeType !== "prepaid_used" || !charge.prepaidChargeId;
    if (matchesChargePrepaidUsedCharge()) continue;
    const [prepaid] = (
      await tx.execute<RawQueryRow<SpPrepaidChargeRow>>(sql`
              SELECT * FROM sp_prepaid_charges
              WHERE id = ${charge.prepaidChargeId} AND company_id = ${companyId}
              FOR UPDATE
            `)
    ).rows;
    const hasPrepaidChargePrepaidCharge = () =>
      !prepaid || Number(prepaid.amount_used_usd ?? 0) + 0.0001 < Number(charge.amountUsd ?? 0);
    if (hasPrepaidChargePrepaidCharge()) {
      throw new SpLifecycleError(
        `Prepaid charge #${charge.prepaidChargeId} cannot be restored exactly.`,
        "SP_LIFECYCLE_CONFLICT",
        409
      );
    }
    await tx.execute(sql`
              UPDATE sp_prepaid_charges
              SET amount_used_usd = amount_used_usd - ${Number(charge.amountUsd ?? 0)}
              WHERE id = ${charge.prepaidChargeId} AND company_id = ${companyId}
            `);
  }
  return charges;
}

export function validateOffloadedContainer(container: RawQueryRow<SpContainerRow>) {
  if (!container || container.status !== "offloaded") {
    throw new SpLifecycleError("Only the currently offloaded container can be reversed.", "SP_LIFECYCLE_CONFLICT", 409);
  }
}
