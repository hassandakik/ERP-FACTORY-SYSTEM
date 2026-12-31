import type { FormerRentalStatement } from "@shared/formerRentalStatement";
import type { Contract, LedgerRow, Payment } from "./types";

export function formerLedgerView(statement: FormerRentalStatement, historicalContract: Contract) {
  const { tenant } = statement;
  const contract: Contract = {
    ...historicalContract,
    id: tenant.contractId,
    unitId: tenant.unitId,
    companyId: tenant.companyId,
    tenantName: tenant.tenantName,
    currency: tenant.currency,
    startDate: tenant.startDate,
    endDate: tenant.endDate,
    rentalAmount: statement.monthlyRent,
    guaranteeAmount: statement.guaranteeRequired,
    guaranteePostedAmount: statement.guaranteePostedAmount,
    guaranteePostedToStatement: statement.guaranteePostedToStatement,
    statementNote: statement.statementNote,
    notes: statement.notes,
    status: "ENDED",
  };
  const ledger: LedgerRow[] = statement.ledger.map((r) => ({
    id: r.id,
    year: Number(r.period.slice(0, 4)),
    month: Number(r.period.slice(5, 7)),
    dueDate: r.dueDate,
    periodStart: r.periodStart,
    periodEnd: r.periodEnd,
    expectedAmount: r.expected,
    paidAmount: r.paid,
    expectedAsOf: Number(r.expected),
    allPostedPaid: Number(r.paid),
    isDue: !tenant.endDate || r.dueDate <= tenant.endDate,
    notes: r.notes,
  }));
  const postedPayments: Payment[] = [],
    scheduledPayments: Payment[] = [],
    guaranteePayments: Payment[] = [];
  for (const p of statement.payments) {
    const payment: Payment = {
      id: p.id,
      amount: p.amount,
      currency: p.currency,
      paymentDate: p.date,
      forYear: Number(p.period.slice(0, 4)),
      forMonth: Number(p.period.slice(5, 7)),
      periodStart: p.periodStart,
      periodEnd: p.periodEnd,
      cashAccountId: null,
      postingStatus: p.status,
      notes: [p.kind, p.status, p.voucherId ? "Voucher #" + p.voucherId : "", p.notes].filter(Boolean).join(" · "),
    };
    const rent = p.kind === "Rent" || p.kind === "Guarantee applied to rent";
    if (rent && (p.status === "POSTED" || p.status === "HISTORICAL")) postedPayments.push(payment);
    else if (rent && p.status === "SCHEDULED") scheduledPayments.push(payment);
    else if (!rent && p.kind.startsWith("Guarantee")) guaranteePayments.push(payment);
  }
  return { contract, ledger, postedPayments, scheduledPayments, guaranteePayments };
}
