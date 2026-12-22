import { and, eq, inArray, isNull } from "drizzle-orm";
import { propertyContracts, propertyUnits, propertyMonthlyLedger, propertyPayments, vouchers } from "@shared/schema";
import { db } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { getRentalBillingDay, getRentalPeriodDueDate } from "./rentalPeriodService";
import { HADI_LINKED_RENT } from "./hadiRentLedgerPolicy";
import { runWithAutoTransferCounterparties } from "./autoTransferScope";
import { isValidRentalBusinessDate } from "./rentalPaymentClassification";

type PaymentEvidence = {
  id: number;
  companyId: number;
  module: string;
  amount: string;
  paymentDate: string;
  postingStatus: string;
  ledgerRowId: number | null;
  voucherId: number | null;
  validVoucher: number | null;
  notes: string | null;
};

export function describeUnlinkPayments(rows: PaymentEvidence[], asOf: string) {
  const posted = rows.filter((p) => p.postingStatus === "POSTED" && p.ledgerRowId !== null && p.paymentDate <= asOf);
  const sum = (payments: PaymentEvidence[]) =>
    payments.reduce((total, payment) => total.plus(toMoney(payment.amount)), new MoneyDecimal(0)).toFixed(2);
  return {
    statementPaid: sum(posted),
    ownerPaid: sum(posted.filter((p) => p.companyId === HADI_LINKED_RENT.propertiesCompanyId)),
    payerPaid: sum(posted.filter((p) => p.companyId === HADI_LINKED_RENT.payerCompanyId)),
    missingVoucherPaymentIds: rows.filter((p) => p.postingStatus === "POSTED" && p.validVoucher === null).map((p) => p.id),
    scheduledPaymentIds: rows.filter((p) => p.postingStatus === "SCHEDULED").map((p) => p.id),
    otherCompanyPaymentIds: rows.filter((p) => ![HADI_LINKED_RENT.payerCompanyId, HADI_LINKED_RENT.propertiesCompanyId].some((id) => id === p.companyId)).map((p) => p.id),
    guaranteePaymentIds: rows.filter((p) => p.ledgerRowId === null || ((p.notes ?? "").includes("[Guarantee release]") || (p.notes ?? "").includes("[Guarantee Received]")) || (p.notes ?? "").includes("[Guarantee applied]")).map((p) => p.id),
  };
}

/**
 * Read-only preflight for separating HADI's shared Properties leases.
 * This deliberately does not copy payments, manufacture settlement evidence,
 * clear links, or change balances. A common operational statement is not proof
 * that the tenant-side payable and landlord-side receipts reconcile.
 */
export async function getHadiRentalUnlinkPreview(companyId: number, asOf: string) {
  if (companyId !== HADI_LINKED_RENT.payerCompanyId) throw new Error("HADI_LINKED_RENT_WRONG_COMPANY");
  if (!isValidRentalBusinessDate(asOf)) throw new Error("HADI_LINKED_RENT_INVALID_AS_OF_DATE");

  return runWithAutoTransferCounterparties([HADI_LINKED_RENT.propertiesCompanyId], () =>
    db.transaction(async (tx) => {
      const contracts = await tx
        .select({ contract: propertyContracts, unit: propertyUnits })
        .from(propertyContracts)
        .innerJoin(propertyUnits, and(eq(propertyUnits.id, propertyContracts.unitId), eq(propertyUnits.companyId, propertyContracts.companyId)))
        .where(and(
          eq(propertyContracts.companyId, HADI_LINKED_RENT.propertiesCompanyId),
          eq(propertyContracts.module, "PROPERTIES"),
          eq(propertyContracts.linkedCompanyId, companyId),
          eq(propertyContracts.status, "ACTIVE"),
        ))
        .orderBy(propertyContracts.id);

      const ids = contracts.map(({ contract }) => contract.id);
      const months = ids.length ? await tx.select({
        row: propertyMonthlyLedger,
        accrualCompanyId: vouchers.companyId,
        liveAccrualVoucherId: vouchers.id,
      }).from(propertyMonthlyLedger)
        .leftJoin(vouchers, and(eq(vouchers.id, propertyMonthlyLedger.accrualVoucherId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)))
        .where(inArray(propertyMonthlyLedger.contractId, ids))
        .orderBy(propertyMonthlyLedger.contractId, propertyMonthlyLedger.year, propertyMonthlyLedger.month) : [];
      const payments = ids.length ? await tx.select({
        payment: propertyPayments,
        validVoucher: vouchers.id,
      }).from(propertyPayments)
        .leftJoin(vouchers, and(eq(vouchers.id, propertyPayments.voucherId), eq(vouchers.companyId, propertyPayments.companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)))
        .where(inArray(propertyPayments.contractId, ids))
        .orderBy(propertyPayments.contractId, propertyPayments.id) : [];
      const existingUnits = await tx.select({ id: propertyUnits.id, unitNumber: propertyUnits.unitNumber })
        .from(propertyUnits)
        .where(and(eq(propertyUnits.companyId, companyId), eq(propertyUnits.module, "ERP")));

      const previews = contracts.map(({ contract, unit }) => {
        const paymentRows = payments.filter(({ payment }) => payment.contractId === contract.id)
          .map(({ payment, validVoucher }) => ({ ...payment, validVoucher }));
        const monthlyRows = months.filter(({ row }) => row.contractId === contract.id);
        const evidence = describeUnlinkPayments(paymentRows, asOf);
        const billingDay = getRentalBillingDay(contract.startDate);
        const expected = monthlyRows.filter(({ row }) => getRentalPeriodDueDate(row.year, row.month, billingDay) <= asOf)
          .reduce((total, { row }) => total.plus(toMoney(row.expectedAmount)), new MoneyDecimal(0));
        const balance = expected.minus(toMoney(evidence.statementPaid));
        return {
          sourceContractId: contract.id,
          sourceUnitId: unit.id,
          sourceCompanyId: contract.companyId,
          destinationCompanyId: companyId,
          unitNumber: unit.unitNumber,
          tenantName: contract.tenantName,
          startDate: contract.startDate,
          monthlyRent: contract.rentalAmount,
          currency: contract.currency,
          guaranteeAmount: contract.guaranteeAmount,
          expectedAsOf: expected.toFixed(2),
          outstandingAsOf: MoneyDecimal.max(0, balance).toFixed(2),
          creditAsOf: MoneyDecimal.max(0, balance.negated()).toFixed(2),
          ...evidence,
          duplicateUnitIds: existingUnits.filter((u) => u.unitNumber === unit.unitNumber).map((u) => u.id),
          monthlyRows: monthlyRows.map(({ row, accrualCompanyId, liveAccrualVoucherId }) => ({
            id: row.id, year: row.year, month: row.month, expected: row.expectedAmount,
            paidCache: row.paidAmount, accrualVoucherId: row.accrualVoucherId, accrualCompanyId,
            liveAccrualVoucherId, usedAdvanceAccount: row.usedAdvanceAccount, usedPrepaidAccount: row.usedPrepaidAccount,
          })),
          payments: paymentRows.map((p) => ({
            id: p.id, companyId: p.companyId, module: p.module, ledgerRowId: p.ledgerRowId,
            voucherId: p.voucherId, validVoucher: p.validVoucher, amount: p.amount,
            currency: p.currency, exchangeRate: p.exchangeRate, paymentDate: p.paymentDate,
            forYear: p.forYear, forMonth: p.forMonth, postingStatus: p.postingStatus,
            paymentGroupId: p.paymentGroupId,
          })),
        };
      });
      return {
        asOf, mode: "READ_ONLY_PREFLIGHT" as const, canApply: false,
        reason: "Independent payment allocation and original-voucher reconciliation must be verified before unlinking.",
        contracts: previews,
      };
    })
  );
}
