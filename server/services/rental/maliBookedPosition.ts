import { sql } from "drizzle-orm";
import { toMoney } from "../../lib/money";
import type { RentalOutstanding } from "./erpRentalPositionMath";

// Reviewed periods use original USD journals through the report date.
// Keep later ordinary payments and unreviewed months on the normal basis.
export function maliPositionQuery(asOf: string) {
  return sql`
 WITH linked AS (
 SELECT l.id AS ledger_id,p.id AS payment_id,p.payment_group_id AS grp
 FROM property_payments p
 JOIN property_monthly_ledger l ON l.id=p.ledger_row_id AND l.contract_id=p.contract_id
 AND l.company_id=p.company_id AND l.module=p.module
 WHERE p.company_id=9 AND p.module='ERP' AND p.contract_id IN (56,57,58,59)
 AND p.posting_status='POSTED' AND p.currency='CFA'
 AND p.payment_group_id ~ '^MALI-USD-2026-[0-9]+$'
 AND split_part(l.notes,'/',1)='[RENT_RECOGNITION_HOLD] '||p.payment_group_id
 ), booked AS (
 SELECT e.ledger_account_id AS account,
 COALESCE(e.base_debit_amount,e.debit_amount)-COALESCE(e.base_credit_amount,e.credit_amount) AS amount
 FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=v.company_id
 WHERE v.company_id=9 AND v.currency='USD' AND v.voucher_type='Journal'
 AND v.deleted_at IS NULL AND NOT v.optional AND v.voucher_number LIKE 'RENT-%'
 AND e.ledger_account_id IN (4920,4931)
 AND COALESCE(v.effective_date,v.voucher_date)<=${asOf}::date
 AND split_part(v.description,'/',1) IN (SELECT grp FROM linked)
 )
 SELECT (SELECT json_agg(ledger_id) FROM linked) AS months,
 (SELECT json_agg(payment_id) FROM linked) AS payments,
 COALESCE(sum(amount) FILTER (WHERE account=4920),0) AS prepaid,
 COALESCE(sum(-amount) FILTER (WHERE account=4931),0) AS payable
 FROM booked`;
}

export type BookedPosition = {
  months: number[] | null;
  payments: number[] | null;
  prepaid: string;
  payable: string;
};

export function withBookedRent(ordinary: RentalOutstanding, booked?: BookedPosition): RentalOutstanding {
  if (!booked) return ordinary;
  return {
    prepaidRent: toMoney(booked.prepaid).plus(ordinary.prepaidRent).toNumber(),
    rentPayable: toMoney(booked.payable).plus(ordinary.rentPayable).toNumber(),
  };
}
