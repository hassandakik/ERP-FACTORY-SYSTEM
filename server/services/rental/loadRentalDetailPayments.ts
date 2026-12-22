import { desc, eq } from "drizzle-orm";
import { propertyPayments } from "@shared/schema";
import { db } from "../../db";

function isGuarantee(payment: typeof propertyPayments.$inferSelect) {
  const notes = payment.notes ?? "";
  return (
    payment.ledgerRowId === null || notes.includes("[Guarantee release]") || notes.includes("[Guarantee Received]")
  );
}

export async function loadRentalDetailPayments(contractId: number, asOfDate: string) {
  const payments = await db
    .select()
    .from(propertyPayments)
    .where(eq(propertyPayments.contractId, contractId))
    .orderBy(desc(propertyPayments.paymentDate));
  const rent = payments.filter((payment) => !isGuarantee(payment));
  return {
    guaranteePayments: payments.filter(isGuarantee),
    postedPayments: rent.filter(
      (p) => (p.postingStatus === "POSTED" || p.postingStatus === "HISTORICAL") && String(p.paymentDate) <= asOfDate
    ),
    scheduledPayments: rent.filter((p) => p.postingStatus === "SCHEDULED"),
  };
}
