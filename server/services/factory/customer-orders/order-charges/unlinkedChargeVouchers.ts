import { db, type DbTransaction } from "../../../../db";
import { customers, vouchers } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { preChargeVoucherNumber } from "../shared/orderChargeLedger";

export async function existingCustomerLedgerAccountId(customerId: number): Promise<number | null> {
  const [customer] = await db
    .select({ ledgerAccountId: customers.ledgerAccountId })
    .from(customers)
    .where(eq(customers.id, customerId));
  return customer?.ledgerAccountId ?? null;
}

/** Charges saved before the voucher link are found by their PRE- number or their invoice number. */
export async function findUnlinkedChargeVouchersTx(
  tx: DbTransaction,
  {
    invoiceNumber,
    orderId,
    chargeId,
    companyId,
  }: { invoiceNumber: string | null; orderId: number; chargeId: number; companyId: number }
) {
  // Legacy fallback: PRE-voucher pattern + invoice-number pattern
  const legacyPatterns: string[] = [preChargeVoucherNumber(orderId, chargeId)];
  if (invoiceNumber) legacyPatterns.push(`CHARGE-${invoiceNumber}-${chargeId}-%`);
  const legacyMatches = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        sql`(${vouchers.voucherNumber} = ${legacyPatterns[0]}${
          legacyPatterns.length > 1 ? sql` OR ${vouchers.voucherNumber} LIKE ${legacyPatterns[1]}` : sql``
        })`
      )
    );
  return legacyMatches.map((v) => v.id);
}
