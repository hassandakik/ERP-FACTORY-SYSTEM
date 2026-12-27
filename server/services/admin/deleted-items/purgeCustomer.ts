import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import {
  firstFound,
  PermanentDeleteRefused,
  CUSTOMER_HAS_HISTORY_MESSAGE,
  CUSTOMER_HAS_OPENING_MESSAGE,
} from "./permanent-delete-helpers";
import { sql, and, eq } from "drizzle-orm";
import { customers } from "@shared/schema";
import { toMoney } from "../../../lib/money";
import { writeAuditEvent } from "../../audit";

interface PurgeCustomerInput {
  itemId: number;
  companyId: number;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

async function deleteCustomerDocuments(tx: DbTransaction, { itemId }: { itemId: number }) {
  // 1. Null out nullable FKs (keep bales intact)
  await tx.execute(sql`UPDATE bales SET customer_id = NULL WHERE customer_id = ${itemId}`);

  // 2. Delete dispatch sub-rows (deepest first)
  await tx.execute(sql`
              DELETE FROM customer_dispatch_bale_scans
              WHERE batch_id IN (SELECT id FROM customer_dispatch_batches WHERE customer_id = ${itemId})`);
  await tx.execute(sql`
              DELETE FROM customer_dispatch_truck_rides
              WHERE batch_id IN (SELECT id FROM customer_dispatch_batches WHERE customer_id = ${itemId})`);
  await tx.execute(sql`DELETE FROM customer_dispatch_batches WHERE customer_id = ${itemId}`);

  // 3. Delete invoice loading sessions
  await tx.execute(sql`DELETE FROM factory_invoice_loading_sessions WHERE customer_id = ${itemId}`);

  // 5. Delete customer order children then orders
  await tx.execute(sql`
              DELETE FROM customer_order_bales_history
              WHERE order_id IN (SELECT id FROM customer_orders WHERE customer_id = ${itemId})`);
  await tx.execute(sql`
              DELETE FROM customer_order_bales
              WHERE order_id IN (SELECT id FROM customer_orders WHERE customer_id = ${itemId})`);
  await tx.execute(sql`
              DELETE FROM customer_order_lines
              WHERE order_id IN (SELECT id FROM customer_orders WHERE customer_id = ${itemId})`);
  await tx.execute(sql`
              DELETE FROM customer_order_charges
              WHERE order_id IN (SELECT id FROM customer_orders WHERE customer_id = ${itemId})`);
  await tx.execute(sql`DELETE FROM customer_orders WHERE customer_id = ${itemId}`);

  // 6. Delete customer proforma children then proformas
  await tx.execute(sql`
              DELETE FROM proforma_stock_reservations
              WHERE proforma_id IN (SELECT id FROM customer_proformas WHERE customer_id = ${itemId})`);
  await tx.execute(sql`
              DELETE FROM customer_proforma_lines
              WHERE proforma_id IN (SELECT id FROM customer_proformas WHERE customer_id = ${itemId})`);
  await tx.execute(sql`DELETE FROM customer_proformas WHERE customer_id = ${itemId}`);
}

export function purgeCustomer({ itemId, companyId, sessionUserId, sessionUsername }: PurgeCustomerInput) {
  return db.transaction(async (tx) => {
    // Wave 12: refused while a voucher line or a sale names the customer
    // (posted lines used to have the customer cleared).
    if (
      await firstFound(tx, [
        sql`SELECT 1 FROM voucher_entries WHERE customer_id = ${itemId}`,
        sql`SELECT 1 FROM container_sales WHERE customer_id = ${itemId}`,
        sql`SELECT 1 FROM factory_pos_sales WHERE customer_id = ${itemId}`,
      ])
    ) {
      throw new PermanentDeleteRefused(CUSTOMER_HAS_HISTORY_MESSAGE);
    }
    const [customer] = await tx
      .select()
      .from(customers)
      .where(and(eq(customers.id, itemId), eq(customers.companyId, companyId)))
      .for("update");
    // Wave 18 (B): a non-zero opening is history too.
    if (customer && !toMoney(customer.openingBalance ?? "0").isZero()) {
      throw new PermanentDeleteRefused(CUSTOMER_HAS_OPENING_MESSAGE);
    }
    await deleteCustomerDocuments(tx, { itemId });

    // 7. Delete the customer (customerBalances + customerLogos cascade automatically)
    await tx.execute(sql`DELETE FROM customers WHERE id = ${itemId} AND company_id = ${companyId}`);

    await writeAuditEvent(
      {
        userId: sessionUserId ?? "unknown",
        username: sessionUsername || "unknown",
        companyId: companyId,
        action: "delete",
        tableName: "customers",
        recordId: itemId,
        recordIdentifier: customer?.legalName ?? null,
        changes: { permanentDelete: { new: true }, customer: { old: customer ?? null } },
      },
      tx
    );
  });
}
