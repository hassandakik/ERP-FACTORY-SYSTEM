/**
 * Production bonus claims (daily, weekly and manual) have dedicated,
 * source-backed Factory Daybook rows. Their payment and reversal vouchers must
 * not also appear as synthetic Payment/Receipt rows, which would bypass the
 * bonus reversal action and keep a reversed (deleted) bonus visible.
 */
import { sql, type SQL } from "drizzle-orm";
import { vouchers } from "@shared/schema";

/** Conditions for the paginated Daybook query, with the voucher table aliased `v`. */
export const BONUS_VOUCHER_EXCLUSIONS_SQL_TEXT: readonly string[] = [
  `NOT EXISTS (SELECT 1 FROM factory_target_bonus_payments p WHERE p.company_id = v.company_id
    AND (p.payment_voucher_id = v.id OR p.reversal_voucher_id = v.id))`,
  `NOT EXISTS (SELECT 1 FROM factory_target_bonus_weekly_payments p WHERE p.company_id = v.company_id
    AND (p.payment_voucher_id = v.id OR p.reversal_voucher_id = v.id))`,
  `NOT EXISTS (SELECT 1 FROM factory_target_bonus_manual_payments p WHERE p.company_id = v.company_id
    AND (p.payment_voucher_id = v.id OR p.reversal_voucher_id = v.id))`,
];

/** The same conditions for the legacy Daybook query over the `vouchers` table. */
export function bonusVoucherExclusions(companyId: number): SQL[] {
  return [
    sql`NOT EXISTS (
      SELECT 1 FROM factory_target_bonus_payments p WHERE p.company_id = ${companyId}
        AND (p.payment_voucher_id = ${vouchers.id} OR p.reversal_voucher_id = ${vouchers.id})
    )`,
    sql`NOT EXISTS (
      SELECT 1 FROM factory_target_bonus_weekly_payments p WHERE p.company_id = ${companyId}
        AND (p.payment_voucher_id = ${vouchers.id} OR p.reversal_voucher_id = ${vouchers.id})
    )`,
    sql`NOT EXISTS (
      SELECT 1 FROM factory_target_bonus_manual_payments p WHERE p.company_id = ${companyId}
        AND (p.payment_voucher_id = ${vouchers.id} OR p.reversal_voucher_id = ${vouchers.id})
    )`,
  ];
}
