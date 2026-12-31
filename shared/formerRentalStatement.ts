/** Read-only historical rental statement, independent from active rental overview data. */
export type FormerTenant = {
  companyId: number;
  contractId: number;
  unitId: number;
  tenantName: string;
  unitNumber: string;
  locationGroup: string;
  unitType: string;
  currency: string;
  startDate: string;
  endDate: string | null;
};
export type FormerRentalStatement = {
  tenant: FormerTenant;
  monthlyRent: string;
  guaranteeRequired: string;
  guaranteePostedAmount: string;
  guaranteePostedToStatement: boolean;
  guaranteeReceipts: string | null;
  guaranteeRefunds: string | null;
  guaranteeApplied: string | null;
  guaranteeNet: string | null;
  notes: string | null;
  statementNote: string | null;
  totalExpected: string;
  totalPaid: string;
  balance: string;
  allocationMismatch: boolean;
  ledger: {
    id: number;
    period: string;
    periodStart?: string | null;
    periodEnd?: string | null;
    dueDate: string;
    expected: string;
    paid: string;
    balance: string;
    notes: string | null;
  }[];
  payments: {
    id: number;
    date: string;
    period: string;
    periodStart?: string | null;
    periodEnd?: string | null;
    amount: string;
    currency: string;
    status: string;
    kind: string;
    voucherId: number | null;
    notes: string | null;
  }[];
  guaranteeVouchers: {
    id: number;
    number: string;
    date: string;
    type: string;
    amount: string;
    currency: string;
    description: string | null;
  }[];
};
export type StatementTable = { title: string; headers: string[]; rows: (string | number)[][] };
function periodLabel(row: { period: string; periodStart?: string | null; periodEnd?: string | null }) {
  return row.periodStart && row.periodEnd ? `${row.period} (${row.periodStart} – ${row.periodEnd})` : row.period;
}
export function formerStatementTables(s: FormerRentalStatement): StatementTable[] {
  const t = s.tenant;
  return [
    {
      title: "Contract details",
      headers: ["Field", "Value"],
      rows: [
        ["Contract", t.contractId],
        ["Tenant", t.tenantName],
        ["Unit", t.locationGroup + " / " + t.unitNumber],
        ["Unit type", t.unitType],
        ["Start date", t.startDate],
        ["End date", t.endDate ?? "Not recorded"],
        ["Currency", t.currency],
        ["Monthly rent", Number(s.monthlyRent)],
        ["Rent charged (recorded)", Number(s.totalExpected)],
        ["Rent paid (recorded)", Number(s.totalPaid)],
        ["Rent balance (negative = credit)", Number(s.balance)],
        ["Contract guarantee", Number(s.guaranteeRequired)],
        ["Recorded guarantee posting amount", Number(s.guaranteePostedAmount)],
        [
          "Matched guarantee receipts (USD)",
          s.guaranteeReceipts === null ? "Not verified" : Number(s.guaranteeReceipts),
        ],
        ["Matched guarantee refunds (USD)", s.guaranteeRefunds === null ? "Not verified" : Number(s.guaranteeRefunds)],
        [
          "Matched guarantee applied to rent (USD)",
          s.guaranteeApplied === null ? "Not verified" : Number(s.guaranteeApplied),
        ],
        ["Net matched guarantee vouchers (USD)", s.guaranteeNet === null ? "Not verified" : Number(s.guaranteeNet)],
        ["Guarantee posting flag", s.guaranteePostedToStatement ? "Posted" : "Not posted / reset"],
        [
          "Allocation evidence",
          s.allocationMismatch
            ? "Recorded paid differs from posted rent allocations; review history"
            : "Matches recorded paid",
        ],
        ["Statement note", s.statementNote ?? ""],
        ["Contract notes", s.notes ?? ""],
      ],
    },
    {
      title: "Monthly rent ledger (" + t.currency + ")",
      headers: ["Period", "Due date", "Charged", "Paid", "Balance", "Notes"],
      rows: s.ledger.map((r) => [
        periodLabel(r),
        r.dueDate,
        Number(r.expected),
        Number(r.paid),
        Number(r.balance),
        r.notes ?? "",
      ]),
    },
    {
      title: "Payment and guarantee activity",
      headers: ["Date", "Period", "Kind", "Status", "Amount", "Currency", "Voucher ID", "Notes"],
      rows: s.payments.map((p) => [
        p.date,
        periodLabel(p),
        p.kind,
        p.status,
        Number(p.amount),
        p.currency,
        p.voucherId ?? "",
        p.notes ?? "",
      ]),
    },
    {
      title: "Live guarantee vouchers (separate accounting evidence; do not add to payments)",
      headers: ["Date", "Voucher ID", "Number", "Type", "Amount", "Currency", "Description"],
      rows: s.guaranteeVouchers.map((v) => [
        v.date,
        v.id,
        v.number,
        v.type,
        Number(v.amount),
        v.currency,
        v.description ?? "",
      ]),
    },
  ];
}

// Stored monetary columns are fixed-point decimal strings. Preserve recorded cent amounts
// and exclude charges whose contractual due date is after departure, without erasing prepaid credits.
const cents = (value: string): bigint => {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) throw new Error("Invalid stored rental amount");
  return BigInt(m[1] + (m[2] + (m[3] ?? "").padEnd(2, "0")));
};
const decimal = (value: bigint): string => {
  const magnitude = (value < 0n ? -value : value).toString().padStart(3, "0");
  return (value < 0n ? "-" : "") + magnitude.slice(0, -2) + "." + magnitude.slice(-2);
};
export function formerRentLedger(
  rows: readonly {
    id: number;
    period: string;
    dueDate: string;
    expected: string;
    paid: string;
    notes: string | null;
  }[],
  endDate: string | null
) {
  let expected = 0n,
    paid = 0n;
  const ledger = rows.map((row) => {
    const charge = endDate && row.dueDate > endDate ? 0n : cents(row.expected);
    const payment = cents(row.paid);
    expected += charge;
    paid += payment;
    return { ...row, expected: decimal(charge), paid: decimal(payment), balance: decimal(charge - payment) };
  });
  return { ledger, totalExpected: decimal(expected), totalPaid: decimal(paid), balance: decimal(expected - paid) };
}
