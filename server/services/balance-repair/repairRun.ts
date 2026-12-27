import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import type { StoredTransferRow } from "./repairRunHelpers";

export type RunItem =
  | { kind: "ledger"; id: number; oldPaid: number }
  | { kind: "entry"; id: number }
  | { kind: "undeleted"; id: number }
  | { kind: "orphan"; id: number; voucherNumber: string }
  | { kind: "transfer"; row: StoredTransferRow }
  | { kind: "deposit"; contractId: number; oldFlag: boolean; oldPostedAmount: number };

/** Apply refused because its run cannot be recorded in full; answered with 422. */
export class RepairRunNotRecordableError extends Error {
  constructor() {
    super(
      "This repair cannot be recorded in full for undo (a value is too long for the audit record), so it was not applied"
    );
    this.name = "RepairRunNotRecordableError";
  }
}

/** Read the full transfer row before apply deletes it. */
export async function loadTransferRow(exec: DatabaseOrTransaction, transferId: number): Promise<StoredTransferRow> {
  const [row] = resultRows<Record<string, unknown>>(
    await exec.execute(sql`
      SELECT id, transfer_type, from_company_id, to_company_id, transfer_date::text AS transfer_date,
             amount::text AS amount, from_ledger_account_id, to_ledger_account_id, from_voucher_id,
             to_voucher_id, description, source_payment_id, created_at::text AS created_at
        FROM inter_company_transfers WHERE id = ${transferId}
    `)
  );
  const optional = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  return {
    id: Number(row.id),
    transfer_type: String(row.transfer_type),
    from_company_id: Number(row.from_company_id),
    to_company_id: Number(row.to_company_id),
    transfer_date: String(row.transfer_date),
    amount: String(row.amount),
    from_ledger_account_id: Number(row.from_ledger_account_id),
    to_ledger_account_id: Number(row.to_ledger_account_id),
    from_voucher_id: optional(row.from_voucher_id),
    to_voucher_id: optional(row.to_voucher_id),
    description: row.description === null || row.description === undefined ? null : String(row.description),
    source_payment_id: optional(row.source_payment_id),
    created_at: String(row.created_at),
  };
}
