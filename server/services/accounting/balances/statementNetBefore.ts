import { eq, sql } from "drizzle-orm";
import { voucherEntries } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../../db";
import { VOUCHER_BOOKED_ON } from "./ledgerBalanceEngineLiveVouchersOf";

const LINE_TARGETS = {
  bank: voucherEntries.bankAccountId,
  fixedAsset: voucherEntries.fixedAssetId,
  employee: voucherEntries.employeeId,
} as const;

/**
 * Debit minus credit of one account's posted lines booked before `before`: the
 * amount a statement starting on that date brings forward.
 */
export async function loadStatementNetBefore(
  executor: Pick<DatabaseOrTransaction, "execute">,
  query: { companyId: number; target: keyof typeof LINE_TARGETS; id: number; before: string }
): Promise<string> {
  const result = await executor.execute<{ net: string }>(sql`
    SELECT COALESCE(SUM(${voucherEntries.debitAmount} - ${voucherEntries.creditAmount}), 0)::text AS net
    FROM ${voucherEntries}
    JOIN vouchers v ON v.id = ${voucherEntries.voucherId}
    WHERE ${eq(LINE_TARGETS[query.target], query.id)}
      AND v.company_id = ${query.companyId}
      AND v.optional = false
      AND v.deleted_at IS NULL
      AND ${VOUCHER_BOOKED_ON} < ${query.before}::date
  `);
  return result.rows[0]?.net ?? "0";
}
