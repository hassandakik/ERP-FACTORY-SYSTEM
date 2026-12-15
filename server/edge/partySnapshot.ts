/**
 * Full offline mode (Phase D3): a customer or supplier and its posted activity
 * as they stand, reduced to one SHA-256. A PC records it before an offline
 * delete; the cloud computes it the same way before removing, so a record
 * edited or posted to in the cloud meanwhile is held, not removed silently.
 *
 * Covered: the record's own fields (not its id) and the number and amounts of
 * the posted voucher lines naming it.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../db";
import { hashEvidence } from "./edgeSyncStageProtocol.mjs";

export type PartyKind = "customer" | "supplier";

/** The digest, with the record locked; null if it is not a live record of this company. */
export async function phase9PartySnapshotTx(
  tx: Pick<DbTransaction, "execute">,
  kind: PartyKind,
  companyId: number,
  id: number
): Promise<string | null> {
  const record =
    kind === "customer"
      ? await tx.execute(sql`
          SELECT code, legal_name, phone, opening_balance::text AS opening_balance, opening_balance_side,
                 active, statement_note, payment_terms_days, ledger_account_id
            FROM customers WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL FOR UPDATE`)
      : await tx.execute(sql`
          SELECT code, legal_name, email, phone, address, tax_id, payment_terms,
                 opening_balance::text AS opening_balance, active, stock_group_id
            FROM suppliers WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL FOR UPDATE`);
  const row = record.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const activity =
    kind === "customer"
      ? await tx.execute(sql`
          SELECT count(*)::int AS lines, coalesce(sum(e.debit_amount), 0)::text AS debit,
                 coalesce(sum(e.credit_amount), 0)::text AS credit
            FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id
           WHERE e.customer_id = ${id} AND v.company_id = ${companyId} AND v.deleted_at IS NULL`)
      : await tx.execute(sql`
          SELECT count(*)::int AS lines, coalesce(sum(e.debit_amount), 0)::text AS debit,
                 coalesce(sum(e.credit_amount), 0)::text AS credit
            FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id
           WHERE e.supplier_id = ${id} AND v.company_id = ${companyId} AND v.deleted_at IS NULL`);
  return hashEvidence({ kind, record: row, activity: activity.rows[0] });
}
