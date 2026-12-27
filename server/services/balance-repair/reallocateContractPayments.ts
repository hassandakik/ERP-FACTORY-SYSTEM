import { db } from "../../db";
import { propertyMonthlyLedger, propertyPayments } from "../../../shared/schema";
import { eq } from "drizzle-orm";

interface ReallocateContractPaymentsInput {
  ledgerMap: Map<string, { id: number; expected: number; paid: number }>;
  paymentUpdates: { id: number; forYear: number; forMonth: number; ledgerRowId: number | null }[];
  payments: { id: number; forYear: number; forMonth: number; ledgerRowId: number | null }[];
}

/** Saves the new month of each payment and returns how many payments changed. */
export function reallocateContractPayments({ ledgerMap, paymentUpdates, payments }: ReallocateContractPaymentsInput) {
  return db.transaction(async (tx) => {
    let fixed = 0;
    for (const [, row] of ledgerMap) {
      await tx
        .update(propertyMonthlyLedger)
        .set({ paidAmount: row.paid.toFixed(2) })
        .where(eq(propertyMonthlyLedger.id, row.id));
    }
    for (const upd of paymentUpdates) {
      const original = payments.find((p) => p.id === upd.id);
      if (
        original &&
        (Number(original.forYear) !== upd.forYear ||
          Number(original.forMonth) !== upd.forMonth ||
          original.ledgerRowId !== upd.ledgerRowId)
      ) {
        await tx
          .update(propertyPayments)
          .set({ forYear: upd.forYear, forMonth: upd.forMonth, ledgerRowId: upd.ledgerRowId })
          .where(eq(propertyPayments.id, upd.id));
        fixed++;
      }
    }
    return fixed;
  });
}
