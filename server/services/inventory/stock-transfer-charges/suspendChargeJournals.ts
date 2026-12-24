import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { stockChargeConflict } from "../stockTransferChargeLifecycleState";

// Archive only this posting cycle. Payments have separate posting identities.
// The original records stay available for audit, with no counter-journal.
export async function suspendChargeJournals(
  tx: DbTransaction,
  companyId: number,
  transferId: number,
  originalId: number,
  moveTo?: string
) {
  const journals = await tx.execute<{ id: number; voucher_date: string }>(sql`
    SELECT v.id, v.voucher_date::text AS voucher_date
    FROM vouchers v JOIN accounting_posting_requests r ON r.voucher_id=v.id AND r.company_id=v.company_id
    WHERE v.company_id=${companyId} AND v.deleted_at IS NULL AND v.optional IS FALSE
      AND v.voucher_type='Journal' AND split_part(r.source_id, ':', 1)=${String(transferId)}
      AND ((r.source_type='stock-transfer-order-charges' AND v.id=${originalId})
        OR (r.source_type='stock-transfer-order-charge-correction' AND v.id > ${originalId}))
    ORDER BY v.id FOR UPDATE OF v
  `);
  const ids = journals.rows.map((row) => row.id);
  if (!ids.includes(originalId)) throw stockChargeConflict("The linked charge journal was not found.");
  for (const day of new Set(journals.rows.map((row) => row.voucher_date))) {
    await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${companyId}, ${day}::date)`);
  }
  await tx.execute(sql`
    UPDATE stock_transfer_vouchers SET charge_lifecycle = charge_lifecycle ||
      jsonb_build_object('suspending', pg_current_xact_id()::text) WHERE id=${transferId}
  `);
  const list = sql.join(
    ids.map((id) => sql`${id}`),
    sql`,`
  );
  // The optional transfer itself drops out of historical quantity calculations.
  // Retire its charge-only valuation evidence on the same dates as its journals.
  await tx.execute(sql`
    ${moveTo ? sql`UPDATE inventory_value_movements m SET source_number=${moveTo} FROM vouchers v` : sql`DELETE FROM inventory_value_movements m USING vouchers v`}
    WHERE v.id IN (${list}) AND v.company_id=${companyId} AND m.company_id=v.company_id
      AND m.source_number=v.voucher_number AND split_part(m.source_id, ':', 1)=${String(transferId)}
      AND m.source_type IN ('stock-transfer-order-charges','stock-transfer-order-charge-correction')
      AND m.quantity_delta=0
  `);
  const result = await tx.execute(sql`
    UPDATE vouchers SET optional=true, deleted_at=now()
    WHERE company_id=${companyId} AND id IN (${list}) RETURNING id
  `);
  if (result.rows.length !== ids.length) throw stockChargeConflict("Unable to suspend every linked charge.");
  return ids;
}
