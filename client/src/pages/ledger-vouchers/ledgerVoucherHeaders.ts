import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import { isInternalHistoricalSupplierRoutineRow } from "@shared/internalHistoricalSupplierRoutineRow";
import type { LedgerVouchersData } from "./LedgerVouchersHelpers";
import { voucherListsText } from "@/i18n/catalog/voucher-lists";

export type LedgerLine = LedgerVouchersData["vouchers"][number];
export const ledgerVoucherFields = ["date", "kind", "particulars"] as const;
type Field = (typeof ledgerVoucherFields)[number];
export const ledgerVoucherLabels: Record<Field, string> = {
  get date() {
    return voucherListsText("voucher-lists.date");
  },
  get kind() {
    return voucherListsText("voucher-lists.type");
  },
  get particulars() {
    return voucherListsText("voucher-lists.particulars");
  },
};
export const ledgerVoucherKinds: Record<Field, HeaderKind> = { date: "date", kind: "text", particulars: "text" };
export const ledgerVoucherValues: ColumnValues<LedgerLine, Field> = {
  date: (row) => row.date || null,
  kind: (row) => row.voucherType || null,
  particulars: (row) => row.particulars || null,
};

/** Presentation-only suppression; server balances include these posted entries. */
export function prepareLedgerVoucherLines(data: LedgerVouchersData | undefined): LedgerLine[] {
  return (data?.vouchers ?? []).filter((v) => !isInternalHistoricalSupplierRoutineRow({ ...v, voucherDate: v.date }));
}

export function readLedgerVoucherPeriod(
  body: unknown,
  scope: { companyId: number; accountId: number; year: number; month: number; startDate: string; endDate: string }
): LedgerVouchersData {
  const report = body as LedgerVouchersData | null;
  if (
    !report ||
    report.companyId !== scope.companyId ||
    report.account?.id !== scope.accountId ||
    report.year !== scope.year ||
    report.month !== scope.month ||
    report.startDate !== scope.startDate ||
    report.endDate !== scope.endDate ||
    !Array.isArray(report.vouchers) ||
    report.vouchers.some(
      (row) =>
        row?.companyId !== scope.companyId ||
        !Number.isFinite(row.runningBalance) ||
        typeof row.date !== "string" ||
        row.date < scope.startDate ||
        row.date > scope.endDate
    )
  ) {
    throw new Error(voucherListsText("voucher-lists.theServerDidNot"));
  }
  return report;
}
