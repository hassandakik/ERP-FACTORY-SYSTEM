import { sql } from "drizzle-orm";

// Voucher totals are USD, but the contract stores its posted guarantee in
// contract currency. Only use a matching, fully evidenced deposit debit.
export function guaranteeVoucherAmounts(companyId: number) {
  return sql`
    SELECT v.voucher_number, COALESCE((
      SELECT e.transaction_debit_amount
      FROM voucher_entries e
      JOIN ledger_accounts a ON a.id=e.ledger_account_id AND a.company_id=v.company_id
      JOIN property_contracts c ON c.company_id=v.company_id
        AND c.id::text=split_part(v.voucher_number,'-',3)
      WHERE e.company_id=v.company_id AND e.voucher_id=v.id
        AND v.voucher_number ~ '^GUAR-[0-9]+-[0-9]+$'
        AND NOT v.optional AND v.currency=c.currency AND c.currency <> 'USD'
        AND e.transaction_currency=c.currency AND e.transaction_debit_amount>0
        AND e.base_debit_amount=v.total_amount AND v.total_amount>0
        AND (a.code='SEC-DEP-PAID' OR a.code LIKE 'SEC-DEP-PAID-%')
    ),v.total_amount) AS total_amount
    FROM vouchers v WHERE v.company_id=${companyId} AND v.deleted_at IS NULL
      AND v.voucher_number LIKE 'GUAR-%'
  `;
}
