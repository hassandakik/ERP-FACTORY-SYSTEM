import { and, eq, inArray } from "drizzle-orm";
import { propertyMonthlyLedger, propertyPayments, vouchers, ledgerAccounts, voucherEntries } from "@shared/schema";
import { type DbTransaction } from "../../db";
export async function rentalProofTx(
  tx: DbTransaction,
  months: (typeof propertyMonthlyLedger.$inferSelect)[],
  payments: (typeof propertyPayments.$inferSelect)[]
) {
  const voucherIds = [
    ...new Set(
      [...months.map((m) => m.accrualVoucherId), ...payments.map((p) => p.voucherId)].filter(
        (id): id is number => id !== null
      )
    ),
  ];
  const proofVouchers = voucherIds.length
    ? await tx
        .select({
          id: vouchers.id,
          companyId: vouchers.companyId,
          deletedAt: vouchers.deletedAt,
          optional: vouchers.optional,
          voucherType: vouchers.voucherType,
        })
        .from(vouchers)
        .where(inArray(vouchers.id, voucherIds))
        .orderBy(vouchers.id)
    : [];
  const proof = new Map(proofVouchers.map((v) => [v.id, v]));
  const cashIds = [...new Set(payments.map((p) => p.cashAccountId).filter((id): id is number => id !== null))];
  const cash = cashIds.length
    ? await tx
        .select({ id: ledgerAccounts.id, companyId: ledgerAccounts.companyId })
        .from(ledgerAccounts)
        .where(inArray(ledgerAccounts.id, cashIds))
        .orderBy(ledgerAccounts.id)
    : [];
  const cashOwner = new Map(cash.map((a) => [a.id, a.companyId]));
  const accrualIds = [...new Set(months.map((m) => m.accrualVoucherId).filter((id): id is number => id !== null))];
  const accrualEntries = accrualIds.length
    ? await tx
        .select({
          voucherId: voucherEntries.voucherId,
          accountId: voucherEntries.ledgerAccountId,
          debit: voucherEntries.debitAmount,
          credit: voucherEntries.creditAmount,
          narration: voucherEntries.narration,
        })
        .from(voucherEntries)
        .where(and(eq(voucherEntries.companyId, 1), inArray(voucherEntries.voucherId, accrualIds)))
        .orderBy(voucherEntries.id)
    : [];
  return { proofVouchers, proof, cash, cashOwner, accrualIds, accrualEntries };
}
