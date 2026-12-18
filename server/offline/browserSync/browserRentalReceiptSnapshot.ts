import { eq, asc } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { propertyContracts, propertyUnits, propertyMonthlyLedger, propertyPayments } from "@shared/schema";
import { hashEvidence } from "../../edge/edgeSyncStageProtocol.mjs";
import { toMoney } from "../../lib/money";

type Contract = typeof propertyContracts.$inferSelect;
type Unit = typeof propertyUnits.$inferSelect;
const money = (value: string | null) => (value === null ? null : toMoney(value).toFixed());

export function ordinaryBrowserRental(companyId: number, c: Contract, u: Unit): boolean {
  return (
    c.companyId === companyId &&
    u.companyId === companyId &&
    c.module === "PROPERTIES" &&
    u.module === "PROPERTIES" &&
    c.unitId === u.id &&
    c.status === "ACTIVE" &&
    !c.isInternal &&
    c.linkedCompanyId === null &&
    c.currency === "USD" &&
    toMoney(c.rentalAmount).gt(0) &&
    u.active &&
    u.unitType === "WAREHOUSE"
  );
}

/** Hash persisted financial state, not the synthesized as-of ledger view.
 * A scheduled/posted payment or manual ledger change during the outage
 * means the user must review the allocation again. */
export async function loadBrowserRentalReceiptFingerprint(
  executor: DatabaseOrTransaction,
  companyId: number,
  c: Contract,
  u: Unit,
  lock = false
): Promise<string | null> {
  if (!ordinaryBrowserRental(companyId, c, u)) return null;
  const ledgerQuery = executor
    .select()
    .from(propertyMonthlyLedger)
    .where(eq(propertyMonthlyLedger.contractId, c.id))
    .orderBy(asc(propertyMonthlyLedger.id))
    .limit(2001);
  const ledger = lock ? await ledgerQuery.for("update") : await ledgerQuery;
  const paymentQuery = executor
    .select()
    .from(propertyPayments)
    .where(eq(propertyPayments.contractId, c.id))
    .orderBy(asc(propertyPayments.id))
    .limit(5001);
  const payments = lock ? await paymentQuery.for("update") : await paymentQuery;
  if (
    ledger.length > 2000 ||
    payments.length > 5000 ||
    ledger.some((row) => row.companyId !== companyId || row.module !== "PROPERTIES" || row.unitId !== u.id) ||
    payments.some((row) => row.companyId !== companyId || row.module !== "PROPERTIES" || row.unitId !== u.id)
  )
    return null;
  return hashEvidence({
    version: "browser-rental-receipt-v1",
    contract: [
      c.id,
      c.companyId,
      c.module,
      c.unitId,
      c.tenantName,
      c.startDate,
      c.endDate,
      c.status,
      c.isInternal,
      c.linkedCompanyId,
      c.currency,
      money(c.rentalAmount),
      c.billingPolicy,
      c.openingProration,
      money(c.openingAmount),
      money(c.guaranteeAmount),
      c.guaranteePostedToStatement,
      money(c.guaranteePostedAmount),
    ],
    unit: [u.id, u.companyId, u.module, u.unitType, u.unitNumber, u.locationGroup, u.active],
    ledger: ledger.map((row) => [
      row.id,
      row.year,
      row.month,
      money(row.expectedAmount),
      money(row.paidAmount),
      row.accrualVoucherId,
      row.usedPrepaidAccount,
      row.usedAdvanceAccount,
      row.notes,
    ]),
    payments: payments.map((row) => [
      row.id,
      row.ledgerRowId,
      row.forYear,
      row.forMonth,
      row.paymentDate,
      money(row.amount),
      row.cashAccountId,
      row.voucherId,
      row.currency,
      money(row.exchangeRate),
      row.postingStatus,
      row.paymentGroupId,
      row.notes,
    ]),
  });
}
