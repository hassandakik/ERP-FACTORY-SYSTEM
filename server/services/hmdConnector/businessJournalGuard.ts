import type { PoolClient } from "pg";
import { SecurityFault } from "hmd-system-connector/security";
// Reject linked effects rather than changing another module on a journal grant.
export async function requireStandaloneJournal(db: PoolClient, id: number) {
  const linked = await db.query(
    `select 1 from property_payments where voucher_id=$1
 union all select 1 from inter_company_transfers where from_voucher_id=$1 or to_voucher_id=$1
 union all select 1 from intercompany_payment_requests where from_voucher_id=$1 or dest_voucher_id=$1
 union all select 1 from customer_order_charges where voucher_id=$1
 union all select 1 from purchase_orders where voucher_id=$1
 union all select 1 from factory_fx_agent_wallet_operations where voucher_id=$1
 union all select 1 from stock_transfer_vouchers where voucher_id=$1 or charge_voucher_id=$1 limit 1`,
    [id]
  );
  if (linked.rowCount) throw new SecurityFault("access_denied");
}
