// Extracted from server/routes/balance-repair/apply.ts
import { propertyContracts } from "../../../shared/schema";
import { eq, sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";

export async function repairMissingVoucherEntries(tx: DbTransaction, companyId: number) {
  // ── 2. Fix missing voucher entries ────────────────────────────────────
  const contracts = await tx.select().from(propertyContracts).where(eq(propertyContracts.companyId, companyId));

  const paymentsRows = await tx.execute(sql`
            SELECT
              pp.id, pp.voucher_id, pp.contract_id, pp.module, pp.amount, pp.payment_date,
              pp.cash_account_id, pp.unit_id,
              v.deleted_at AS voucher_deleted_at,
              v.total_amount AS voucher_total,
              v.voucher_type,
              v.voucher_date,
              v.description AS voucher_desc,
              (SELECT COUNT(*) FROM voucher_entries ve WHERE ve.voucher_id = pp.voucher_id) AS entry_count,
              pu.unit_type
            FROM property_payments pp
            JOIN vouchers v ON v.id = pp.voucher_id AND v.company_id = pp.company_id
            LEFT JOIN property_units pu ON pu.id = pp.unit_id
            WHERE pp.company_id = ${companyId} AND pp.voucher_id IS NOT NULL
          `);
  return { contracts, paymentsRows };
}
