import { and, eq, sql } from "drizzle-orm";
import { voucherEntries } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../../db";
import { VOUCHER_BOOKED_ON } from "./ledgerBalanceEngineLiveVouchersOf";
import { higherPriorityTargetsAbsentSql } from "./partyLineRules";

/** The lines each kind of statement lists; a supplier's are only those the balance engine gives to the supplier. */
const LINES_OF = {
  bank: (id: number) => eq(voucherEntries.bankAccountId, id),
  fixedAsset: (id: number) => eq(voucherEntries.fixedAssetId, id),
  employee: (id: number) => eq(voucherEntries.employeeId, id),
  supplier: (id: number) => and(eq(voucherEntries.supplierId, id), higherPriorityTargetsAbsentSql("supplier_id")),
} as const;

/**
 * Debit minus credit of one account's posted lines booked before `before`: the
 * amount a statement starting on that date brings forward. A null company reads
 * every company the session may see.
 */
export async function loadStatementNetBefore(
  executor: Pick<DatabaseOrTransaction, "execute">,
  query: { companyId: number | null; target: keyof typeof LINES_OF; id: number; before: string }
): Promise<string> {
  const result = await executor.execute<{ net: string }>(sql`
    SELECT COALESCE(SUM(${voucherEntries.debitAmount} - ${voucherEntries.creditAmount}), 0)::text AS net
    FROM ${voucherEntries}
    JOIN vouchers v ON v.id = ${voucherEntries.voucherId}
    WHERE ${LINES_OF[query.target](query.id)}
      ${query.companyId === null ? sql`` : sql`AND v.company_id = ${query.companyId}`}
      AND v.optional = false
      AND v.deleted_at IS NULL
      AND ${VOUCHER_BOOKED_ON} < ${query.before}::date
  `);
  return result.rows[0]?.net ?? "0";
}
