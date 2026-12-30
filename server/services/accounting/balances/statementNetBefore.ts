import { and, eq, not, or, sql } from "drizzle-orm";
import { voucherEntries } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../../db";
import { VOUCHER_BOOKED_ON } from "./ledgerBalanceEngineLiveVouchersOf";
import { higherPriorityTargetsAbsentSql } from "./partyLineRules";
import { HADI_ERP_RENT_MERGE, HADI_RETIRED_RENT_ARCHIVED } from "../../rental/hadiRentExpenseConsolidation";

const suppliersOwnLine = () => higherPriorityTargetsAbsentSql("supplier_id") ?? sql`TRUE`;

/** One ledger account's lines; the account a retired rent account was merged into also shows that one's. */
function ledgerLines(id: number, companyId: number | undefined) {
  const own = eq(voucherEntries.ledgerAccountId, id);
  if (companyId !== HADI_ERP_RENT_MERGE.companyId || id !== HADI_ERP_RENT_MERGE.targetLedgerId) return own;
  const retired = eq(voucherEntries.ledgerAccountId, HADI_ERP_RENT_MERGE.legacyLedgerId);
  return or(own, and(retired, sql.raw(HADI_RETIRED_RENT_ARCHIVED)));
}

/**
 * The lines each kind of statement lists. A supplier's are only those the
 * balance engine gives to the supplier; `supplierPayableEvidence` are the
 * supplier-tagged lines it gives to another account.
 */
const LINES_OF = {
  ledger: ledgerLines,
  bank: (id: number) => eq(voucherEntries.bankAccountId, id),
  fixedAsset: (id: number) => eq(voucherEntries.fixedAssetId, id),
  employee: (id: number) => eq(voucherEntries.employeeId, id),
  supplier: (id: number) => and(eq(voucherEntries.supplierId, id), suppliersOwnLine()),
  supplierPayableEvidence: (id: number) => and(eq(voucherEntries.supplierId, id), not(suppliersOwnLine())),
} as const;

/**
 * Debit minus credit of one account's posted lines booked before `before`: the
 * amount a statement starting on that date brings forward.
 */
export async function loadStatementNetBefore(
  executor: Pick<DatabaseOrTransaction, "execute">,
  query: { companyId: number | undefined; target: keyof typeof LINES_OF; id: number; before: string }
): Promise<string> {
  const result = await executor.execute<{ net: string }>(sql`
    SELECT COALESCE(SUM(${voucherEntries.debitAmount} - ${voucherEntries.creditAmount}), 0)::text AS net
    FROM ${voucherEntries}
    JOIN vouchers v ON v.id = ${voucherEntries.voucherId}
    WHERE ${LINES_OF[query.target](query.id, query.companyId)}
      ${query.companyId ? sql`AND v.company_id = ${query.companyId}` : sql``}
      AND v.optional = false
      AND v.deleted_at IS NULL
      AND ${VOUCHER_BOOKED_ON} < ${query.before}::date
  `);
  return result.rows[0]?.net ?? "0";
}
