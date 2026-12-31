import { and, eq, desc, asc, isNull, like } from "drizzle-orm";
import { db } from "../../db";
import { propertyContracts, propertyUnits, propertyMonthlyLedger, propertyPayments, vouchers } from "@shared/schema";
import { formerRentLedger, type FormerTenant, type FormerRentalStatement } from "@shared/formerRentalStatement";
import {
  contractBillingSchedule,
  rentalPeriodDates,
} from "../../routes/rental/units-contracts/contractBillingSchedule";
import { sumMoney } from "../../lib/money";
import { rentalGuaranteeContractId } from "./rentalVoucherTenantDescription";

const formerScope = (companyId: number) =>
  and(
    eq(propertyContracts.companyId, companyId),
    eq(propertyContracts.module, "PROPERTIES"),
    eq(propertyContracts.status, "ENDED")
  );
const ownedUnit = and(
  eq(propertyUnits.id, propertyContracts.unitId),
  eq(propertyUnits.companyId, propertyContracts.companyId),
  eq(propertyUnits.module, propertyContracts.module)
);
const tenantFields = {
  companyId: propertyContracts.companyId,
  contractId: propertyContracts.id,
  unitId: propertyContracts.unitId,
  tenantName: propertyContracts.tenantName,
  unitNumber: propertyUnits.unitNumber,
  locationGroup: propertyUnits.locationGroup,
  unitType: propertyUnits.unitType,
  currency: propertyContracts.currency,
  startDate: propertyContracts.startDate,
  endDate: propertyContracts.endDate,
};

export async function listFormerTenants(companyId: number): Promise<FormerTenant[]> {
  return db
    .select(tenantFields)
    .from(propertyContracts)
    .innerJoin(propertyUnits, ownedUnit)
    .where(formerScope(companyId))
    .orderBy(desc(propertyContracts.endDate), desc(propertyContracts.id));
}
const period = (year: number, month: number) => year + "-" + String(month).padStart(2, "0");
function paymentKind(p: { notes: string | null; ledgerRowId: number | null }): string {
  const notes = (p.notes ?? "").toLowerCase();
  if (notes.includes("[guarantee applied]")) return "Guarantee applied to rent";
  if (notes.includes("[guarantee refund]")) return "Guarantee refund";
  if (notes.includes("[guarantee received]")) return "Guarantee receipt";
  if (notes.includes("[guarantee release]")) return "Guarantee movement";
  return p.ledgerRowId === null ? "Guarantee activity" : "Rent";
}

function rentAllocationsDiffer(
  payments: (typeof propertyPayments.$inferSelect)[],
  tenant: { currency: string },
  rent: ReturnType<typeof formerRentLedger>
) {
  const eligible = payments.filter(
    (p) =>
      (p.postingStatus === "POSTED" || p.postingStatus === "HISTORICAL") &&
      p.ledgerRowId !== null &&
      (paymentKind(p) === "Rent" || paymentKind(p) === "Guarantee applied to rent")
  );
  return (
    eligible.some((p) => p.currency !== tenant.currency) ||
    !sumMoney(eligible.filter((p) => p.currency === tenant.currency).map((p) => p.amount)).eq(rent.totalPaid)
  );
}

/** Uses persisted historical rows only; never creates periods or posts payment/accrual vouchers. */
export async function loadFormerRentalStatement(
  companyId: number,
  unitId: number,
  contractId: number
): Promise<FormerRentalStatement | null> {
  const [match] = await db
    .select({ tenant: tenantFields, contract: propertyContracts })
    .from(propertyContracts)
    .innerJoin(propertyUnits, ownedUnit)
    .where(and(formerScope(companyId), eq(propertyContracts.id, contractId), eq(propertyContracts.unitId, unitId)));
  if (!match) return null;
  const { tenant, contract } = match;
  const [stored, payments, guaranteeCandidates] = await Promise.all([
    db
      .select()
      .from(propertyMonthlyLedger)
      .where(
        and(
          eq(propertyMonthlyLedger.companyId, companyId),
          eq(propertyMonthlyLedger.module, "PROPERTIES"),
          eq(propertyMonthlyLedger.contractId, contractId),
          eq(propertyMonthlyLedger.unitId, unitId)
        )
      )
      .orderBy(asc(propertyMonthlyLedger.year), asc(propertyMonthlyLedger.month)),
    // Include same-company shared-source payment allocations attached to this exact contract;
    // never load another company's vouchers or payments.
    db
      .select()
      .from(propertyPayments)
      .where(
        and(
          eq(propertyPayments.companyId, companyId),
          eq(propertyPayments.contractId, contractId),
          eq(propertyPayments.unitId, unitId)
        )
      )
      .orderBy(asc(propertyPayments.paymentDate), asc(propertyPayments.id)),
    db
      .select({
        id: vouchers.id,
        number: vouchers.voucherNumber,
        date: vouchers.voucherDate,
        type: vouchers.voucherType,
        amount: vouchers.totalAmount,
        currency: vouchers.currency,
        description: vouchers.description,
      })
      .from(vouchers)
      .where(
        and(
          eq(vouchers.companyId, companyId),
          eq(vouchers.optional, false),
          isNull(vouchers.deletedAt),
          like(vouchers.voucherNumber, "GUAR-%-" + contractId)
        )
      )
      .orderBy(asc(vouchers.voucherDate), asc(vouchers.id)),
  ]);
  const schedule = contractBillingSchedule(contract);
  const rent = formerRentLedger(
    stored.map((row) => ({
      id: row.id,
      period: period(row.year, row.month),
      dueDate: schedule.dueDate(row.year, row.month),
      expected: row.expectedAmount,
      paid: row.paidAmount,
      notes: row.notes,
    })),
    tenant.endDate
  );
  const allocationMismatch = rentAllocationsDiffer(payments, tenant, rent);
  const guaranteeVouchers = guaranteeCandidates.filter((v) => rentalGuaranteeContractId(v.number) === contractId);
  // Only sum the recognized receipt/refund/application vouchers in a single verified currency.
  // Cash-transfer journals, deleted/optional vouchers and duplicate payment rows never enter these totals.
  const usd = tenant.currency === "USD" && guaranteeVouchers.every((v) => v.currency === "USD");
  const receipts = sumMoney(
    guaranteeVouchers.filter((v) => /^GUAR-\d/.test(v.number) && v.type === "Receipt").map((v) => v.amount)
  );
  const refunds = sumMoney(
    guaranteeVouchers.filter((v) => v.number.startsWith("GUAR-REFUND-") && v.type === "Payment").map((v) => v.amount)
  );
  const applied = sumMoney(
    guaranteeVouchers.filter((v) => v.number.startsWith("GUAR-RENT-") && v.type === "Journal").map((v) => v.amount)
  );
  const net = receipts.minus(refunds).minus(applied);
  const netVerified =
    usd &&
    !net.isNegative() &&
    ((!contract.guaranteePostedToStatement && !sumMoney([contract.guaranteePostedAmount]).gt(0)) || receipts.gt(0));
  return {
    tenant,
    monthlyRent: contract.rentalAmount,
    guaranteeRequired: contract.guaranteeAmount,
    guaranteePostedAmount: contract.guaranteePostedAmount ?? "0",
    guaranteePostedToStatement: contract.guaranteePostedToStatement,
    guaranteeReceipts: usd ? receipts.toFixed(2) : null,
    guaranteeRefunds: usd ? refunds.toFixed(2) : null,
    guaranteeApplied: usd ? applied.toFixed(2) : null,
    guaranteeNet: netVerified ? net.toFixed(2) : null,
    notes: contract.notes,
    statementNote: contract.statementNote,
    ...rent,
    ledger: rent.ledger.map((r) => ({
      ...r,
      ...rentalPeriodDates(contract, Number(r.period.slice(0, 4)), Number(r.period.slice(5, 7))),
    })),
    allocationMismatch,
    payments: payments.map((p) => ({
      id: p.id,
      date: p.paymentDate,
      period: period(p.forYear, p.forMonth),
      ...(paymentKind(p) === "Rent" || paymentKind(p) === "Guarantee applied to rent"
        ? rentalPeriodDates(contract, p.forYear, p.forMonth)
        : {}),
      amount: p.amount,
      currency: p.currency,
      status: p.postingStatus,
      kind: paymentKind(p),
      voucherId: p.voucherId,
      notes: p.notes,
    })),
    guaranteeVouchers,
  };
}
