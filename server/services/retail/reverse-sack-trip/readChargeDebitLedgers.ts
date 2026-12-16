import { and, eq, gt } from "drizzle-orm";
import { customerOrderCharges, customerOrders, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { type TripPoScope } from "../../../routes/factory/customer-orders/loadingDispatchPoExportData";

export async function readChargeDebitLedgers(tx: DbTransaction, scope: TripPoScope, customerId: number) {
  const debitEntries = await tx
    .select({ voucherId: voucherEntries.voucherId, ledger: voucherEntries.ledgerAccountId })
    .from(customerOrderCharges)
    .innerJoin(customerOrders, eq(customerOrders.id, customerOrderCharges.orderId))
    .innerJoin(voucherEntries, eq(voucherEntries.voucherId, customerOrderCharges.voucherId))
    .where(
      and(
        eq(customerOrders.id, scope.orderId),
        eq(customerOrders.companyId, scope.companyId),
        eq(voucherEntries.companyId, scope.companyId),
        eq(voucherEntries.customerId, customerId),
        gt(voucherEntries.debitAmount, "0")
      )
    );
  return new Map(debitEntries.map((entry) => [entry.voucherId, entry.ledger]));
}
