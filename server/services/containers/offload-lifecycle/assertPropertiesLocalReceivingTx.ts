import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { ContainerOffloadLifecycleError } from "./types";

/** The database evaluates the exact current receipt and cutover enrollment.
 * This guard runs after the physical container lock, before any inventory or
 * accounting write. The SQL trigger independently protects alternate paths. */
export async function assertPropertiesLocalReceivingTx(
  tx: DbTransaction, companyId: number, containerId: number,
  parentAgentCharges: readonly { amountUsd: number }[] = []
) {
  const result = await tx.execute<{reason:string|null;enrolled:boolean}>(sql`
    SELECT public.properties_local_receipt_hold_reason(${companyId},${containerId}) AS reason,
      EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=${companyId}) AS enrolled
  `);
  const row = result.rows[0];
  if (!row) throw new ContainerOffloadLifecycleError("Unable to verify Properties receiving policy", 409, "PROPERTIES_RECEIPT_HELD");
  if (row.reason !== null) throw new ContainerOffloadLifecycleError(row.reason, 409, "PROPERTIES_RECEIPT_HELD");
  if (row.enrolled && parentAgentCharges.some(line => Number(line.amountUsd) !== 0)) {
    throw new ContainerOffloadLifecycleError(
      "Verified local Factory receipts cannot post parent-agent charges to Properties.",
      409, "PROPERTIES_RECEIPT_PARENT_CHARGES_HELD"
    );
  }
  return { enrolled: row.enrolled };
}
