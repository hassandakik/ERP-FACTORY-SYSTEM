import { db, type DbTransaction } from "../../../../db";
import { getOrCreateLedgerAccount } from "../../helpers/factoryRecordHelpers";
import { customers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { lockCustomerOrderTx, orderHasRetailSackClaimTx } from "../shared/orderChargeLedger";

/**
 * Phase 22 (C): every charge route runs in one transaction — the order row is
 * locked first (DI7), the charge, the order totals, the charge voucher (engine,
 * charge posting identity), the customer balance, the daybook and the invoice
 * journal commit together or not at all (F13; the invoice journal used to be
 * synced in a second transaction after the commit).
 */
export class OrderChargeHttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

export async function lockOrderForChargeEditTx(tx: DbTransaction, companyId: number, orderId: number) {
  const order = await lockCustomerOrderTx(tx, companyId, orderId);
  if (!order) throw new OrderChargeHttpError(404, "Order not found");
  if (await orderHasRetailSackClaimTx(tx, companyId, orderId))
    throw new OrderChargeHttpError(
      409,
      "Retail sacks already use this order's posted cost; reverse the linked shipment before changing order charges"
    );
  return order;
}

/** The customer's ledger account, created and linked when the customer has none. */
export async function customerLedgerAccountId(companyId: number, customerId: number): Promise<number> {
  const [customer] = await db
    .select({ ledgerAccountId: customers.ledgerAccountId, legalName: customers.legalName })
    .from(customers)
    .where(eq(customers.id, customerId));
  if (customer?.ledgerAccountId) return customer.ledgerAccountId;
  const customerName = customer?.legalName || `Customer ${customerId}`;
  const accountId = await getOrCreateLedgerAccount(companyId, `CUST-${customerId}`, customerName, "Asset");
  await db.update(customers).set({ ledgerAccountId: accountId }).where(eq(customers.id, customerId));
  return accountId;
}
