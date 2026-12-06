import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import { isInternalHistoricalSupplierRoutineRow } from "@shared/internalHistoricalSupplierRoutineRow";
import type { LedgerVouchersData } from "./LedgerVouchersHelpers";

type LedgerLine = LedgerVouchersData["vouchers"][number] & { runningBalance: number };
export const ledgerVoucherFields = ["date", "kind", "particulars"] as const;
type Field = (typeof ledgerVoucherFields)[number];
export const ledgerVoucherLabels: Record<Field, string> = { date: "Date", kind: "Type", particulars: "Particulars" };
export const ledgerVoucherKinds: Record<Field, HeaderKind> = { date: "date", kind: "text", particulars: "text" };
export const ledgerVoucherValues: ColumnValues<LedgerLine, Field> = {
  date: (row) => row.date || null,
  kind: (row) => row.voucherType || null,
  particulars: (row) => row.particulars || null,
};

/** Calculate balances in posted order, before hiding entries or applying any displayed rule. */
export function prepareLedgerVoucherLines(data: LedgerVouchersData | undefined): LedgerLine[] {
  if (!data) return [];
  let balance = data.openingBalance;
  return data.vouchers
    .map((v) => {
      balance = balance + v.credit - v.debit;
      return { ...v, runningBalance: balance };
    })
    .filter((v) => !isInternalHistoricalSupplierRoutineRow({ ...v, voucherDate: v.date }));
}

export function readLedgerVoucherMonth(
  body: unknown,
  scope: { companyId: number; accountId: number; year: number; month: number }
): LedgerVouchersData {
  const report = body as LedgerVouchersData | null;
  if (
    !report ||
    report.companyId !== scope.companyId ||
    report.account?.id !== scope.accountId ||
    report.year !== scope.year ||
    report.month !== scope.month ||
    !Array.isArray(report.vouchers) ||
    report.vouchers.some((row) => row?.companyId !== scope.companyId)
  ) {
    throw new Error("The server did not return the complete ledger month for this account.");
  }
  return report;
}
