import Decimal from "decimal.js";
import { ReportSourceError, type ReportSourceRow } from "@shared/reportBuilder/dataSources";
const Exact = Decimal.clone({ precision: 100 });
const fail = (): never => {
  throw new ReportSourceError("SOURCE_CONTRACT", "Statement cannot reconcile to canonical posted balances");
};
function cents(value: unknown): Decimal {
  if (typeof value !== "string" || value.length > 60 || !/^-?\d+(\.\d+)?$/.test(value)) return fail();
  const n = new Exact(value);
  if (n.decimalPlaces() > 2) return fail();
  return n;
}
export interface StatementLine {
  entryId: number;
  voucherId: number;
  bookedDate: string;
  voucherNumber: string | null;
  voucherType: string | null;
  description: string | null;
  narration: string | null;
  net: string;
}
/** Each posted line needs a unique positive entry and a calendar-format date inside the period. */
function invalidLine(line: StatementLine, seen: ReadonlySet<number>, from: string | null, asOf: string) {
  return (
    !Number.isSafeInteger(line.entryId) ||
    line.entryId <= 0 ||
    seen.has(line.entryId) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(line.bookedDate) ||
    line.bookedDate > asOf ||
    (!!from && line.bookedDate < from)
  );
}
export function buildStatementRows(
  account: ReportSourceRow,
  lines: readonly StatementLine[],
  from: string | null,
  asOf: string
): ReportSourceRow[] {
  if (account.openingSideAssumed !== false) return fail();
  let balance = cents(account.opening);
  let debit = new Exact(0),
    credit = new Exact(0);
  const common = {
    companyId: account.companyId,
    accountId: account.recordId,
    accountKind: account.kind,
    accountName: account.name,
    currency: "USD",
  };
  const boundary = (rowKind: string, recordId: number, bookedDate: string | null): ReportSourceRow => ({
    ...common,
    recordId,
    rowKind,
    entryId: null,
    voucherId: null,
    bookedDate,
    voucherNumber: null,
    voucherType: null,
    description: null,
    narration: null,
    debit: "0.00",
    credit: "0.00",
    runningBalance: balance.toFixed(2),
  });
  const rows = [boundary("opening", 1, from)];
  const seen = new Set<number>();
  for (const line of [...lines].sort((a, b) => a.bookedDate.localeCompare(b.bookedDate) || a.entryId - b.entryId)) {
    if (invalidLine(line, seen, from, asOf)) return fail();
    seen.add(line.entryId);
    const net = cents(line.net);
    const dr = Exact.max(net, 0),
      cr = Exact.max(net.neg(), 0);
    debit = debit.plus(dr);
    credit = credit.plus(cr);
    balance = balance.plus(net);
    const { net: _net, ...detail } = line;
    rows.push({
      ...common,
      ...detail,
      recordId: rows.length + 1,
      rowKind: "posted",
      debit: dr.toFixed(2),
      credit: cr.toFixed(2),
      runningBalance: balance.toFixed(2),
    });
  }
  if (
    !debit.eq(cents(account.periodDebit)) ||
    !credit.eq(cents(account.periodCredit)) ||
    !balance.eq(cents(account.closing))
  )
    return fail();
  rows.push(boundary("closing", rows.length + 1, asOf));
  return rows;
}
