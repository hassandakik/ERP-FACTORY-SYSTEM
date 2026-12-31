import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { retireVouchersTx, type VoucherRetirementActor } from "../accounting/voucher-retirement/voucherRetirement";
import { isValidRentalBusinessDate } from "./rentalPaymentClassification";

function conflict(message: string): never {
  throw Object.assign(new Error(message), { status: 409 });
}

type LedgerRow = Record<string, unknown>;

/** Only an untouched month may be dropped: nothing paid, recognised or noted on it. */
function requireUntouchedMonth(row: LedgerRow, companyId: number) {
  if (
    row.company_id !== companyId ||
    row.voucher_id ||
    Number(row.paid_amount) ||
    row.used_prepaid_account ||
    row.used_advance_account ||
    row.notes
  )
    conflict("Review the earlier month's payment, recognition or notes before moving the lease.");
}

/** The month's own rent accrual, still exactly as it was posted. */
async function unchangedAccrualVoucher(tx: DbTransaction, companyId: number, row: LedgerRow): Promise<number> {
  const voucher = Number(row.accrual_voucher_id);
  const live = await tx.execute(sql`
      SELECT v.id FROM vouchers v WHERE v.id=${voucher} AND v.company_id=${companyId}
        AND v.deleted_at IS NULL AND NOT v.optional AND v.voucher_type='Journal'
        AND v.description LIKE 'Rent accrual - %' AND v.total_amount=${row.expected_amount}::numeric
        AND NOT EXISTS (SELECT 1 FROM property_monthly_ledger m WHERE m.id<>${row.id}
          AND (m.accrual_voucher_id=v.id OR m.voucher_id=v.id))
        AND NOT EXISTS (SELECT 1 FROM property_payments p WHERE p.voucher_id=v.id)
      FOR UPDATE
    `);
  if (!live.rows.length) conflict("This accrual is shared or changed. Reconcile it before moving the start date.");
  return voucher;
}

// Caller holds the rental-contract advisory lock. Keep every unaffected allocation.
export async function reconcileRentalStart(
  tx: DbTransaction,
  companyId: number,
  id: number,
  start: string,
  actor: VoucherRetirementActor
) {
  if (!isValidRentalBusinessDate(start)) conflict("Enter a valid lease start date.");
  const contract = (
    await tx.execute(sql`
    SELECT start_date::date::text AS old_start, billing_policy, end_date < ${start}::date AS expired
    FROM property_contracts WHERE company_id=${companyId} AND id=${id} FOR UPDATE
  `)
  ).rows[0];
  if (!contract || contract.expired) conflict("Check the lease and its end date.");
  const old = String(contract.old_start);
  if (old === start) return;
  const cutoff = Number(start.slice(0, 4)) * 100 + Number(start.slice(5, 7));
  const rows = (
    await tx.execute(sql`
    SELECT * FROM property_monthly_ledger WHERE contract_id=${id} ORDER BY id FOR UPDATE
  `)
  ).rows;
  const payments = (
    await tx.execute(sql`
    SELECT for_year, for_month FROM property_payments WHERE contract_id=${id} FOR UPDATE
  `)
  ).rows;
  const sameSchedule = contract.billing_policy === "ANNIVERSARY" && old.slice(8) === start.slice(8);
  if (
    !sameSchedule &&
    (payments.length || rows.some((r) => r.accrual_voucher_id || r.voucher_id || Number(r.paid_amount)))
  )
    conflict("Changing the billing day requires reviewing the posted months first.");
  if (payments.some((p) => !p.for_year || !p.for_month || Number(p.for_year) * 100 + Number(p.for_month) < cutoff))
    conflict("Move or reverse payments for months before the new start date first.");
  const retire: number[] = [];
  for (const row of rows) {
    if (Number(row.year) * 100 + Number(row.month) >= cutoff) continue;
    requireUntouchedMonth(row, companyId);
    if (!row.accrual_voucher_id) continue;
    retire.push(await unchangedAccrualVoucher(tx, companyId, row));
  }
  if (retire.length)
    await retireVouchersTx(tx, {
      companyId,
      voucherIds: retire,
      reason: "rent-start-date-correction",
      actor,
    });
  await tx.execute(sql`DELETE FROM property_monthly_ledger
    WHERE contract_id=${id} AND company_id=${companyId} AND year*100+month<${cutoff}`);
}
