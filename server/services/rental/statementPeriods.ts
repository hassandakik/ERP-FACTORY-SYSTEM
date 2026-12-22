type Period = {
  id: number;
  year: number;
  month: number;
  expectedAmount: string;
  paidAmount: string;
  notes: string | null;
};

type Receipt = {
  id: number;
  ledgerRowId: number | null;
  paymentDate: string;
  postingStatus: string | null;
  amount: string;
  forYear: number;
  forMonth: number;
};

const monthKey = (row: Period) => row.year * 12 + row.month;
const dateKey = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));

// Read-only statement allocation. Keep receipt IDs, voucher links and cash dates intact.
// Only carry a whole duplicate installment into the adjacent empty, due period.
export function statementPeriods<L extends Period, P extends Receipt>(
  rows: L[],
  payments: P[],
  startDate: string | Date,
  asOf: string,
  dueDate: (year: number, month: number) => string,
  postedTotal: (row: L) => number,
  reserved: (row: L) => boolean
) {
  const start = startDate instanceof Date ? startDate.toISOString() : startDate;
  const byRow = new Map<number, P[]>();
  for (const p of payments) {
    if (p.ledgerRowId === null) continue;
    const group = byRow.get(p.ledgerRowId) ?? [];
    group.push(p);
    byRow.set(p.ledgerRowId, group);
  }
  const ledger = rows.filter(
    (r) =>
      monthKey(r) >= dateKey(start) ||
      Number(r.expectedAmount) !== 0 ||
      Number(r.paidAmount) !== 0 ||
      postedTotal(r) !== 0 ||
      reserved(r) ||
      byRow.has(r.id) ||
      r.notes
  );
  const replacements = new Map<number, P>();
  const adjusted = new Map<number, number>();
  for (let i = 1; i < ledger.length; i++) {
    const previous = ledger[i - 1];
    const current = ledger[i];
    const pair = byRow.get(previous.id);
    if (!pair || pair.length !== 2 || byRow.has(current.id)) continue;
    const rent = Number(previous.expectedAmount);
    if (
      monthKey(previous) < dateKey(start) ||
      monthKey(current) !== monthKey(previous) + 1 ||
      dueDate(current.year, current.month) > asOf ||
      !(rent > 0) ||
      rent !== Number(current.expectedAmount) ||
      postedTotal(previous) !== 2 * rent ||
      postedTotal(current) !== 0 ||
      reserved(current) ||
      pair.some(
        (p) =>
          !["POSTED", "HISTORICAL"].includes(p.postingStatus ?? "") ||
          p.paymentDate > asOf ||
          Number(p.amount) !== rent ||
          p.forYear !== previous.year ||
          p.forMonth !== previous.month
      )
    ) continue;

    const [first, later] = pair.sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));
    if (dateKey(first.paymentDate) > monthKey(previous) || dateKey(later.paymentDate) !== monthKey(current)) continue;
    replacements.set(later.id, { ...later, ledgerRowId: current.id, forYear: current.year, forMonth: current.month });
    adjusted.set(previous.id, rent);
    adjusted.set(current.id, rent);
  }
  return {
    ledger: ledger.map((r) => {
      const amount = adjusted.get(r.id);
      return amount === undefined ? r : { ...r, paidAmount: amount.toFixed(2) };
    }),
    payments: payments.map((p) => replacements.get(p.id) ?? p),
    adjusted,
  };
}
