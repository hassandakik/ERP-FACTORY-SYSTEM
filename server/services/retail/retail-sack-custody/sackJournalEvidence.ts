import { MoneyDecimal } from "../../../lib/money";
import type { voucherEntries } from "@shared/schema";
import type { lockVoucherTx } from "../../accounting/voucherCorrectionHelpers";

export type SackVoucher = Awaited<ReturnType<typeof lockVoucherTx>>;
export type SackVoucherEntry = typeof voucherEntries.$inferSelect;
export function matchesSackJournalHeader(voucher: SackVoucher, number: string, locationId: number) {
  return (
    !voucher.deletedAt &&
    !voucher.optional &&
    voucher.postedByEngine &&
    !voucher.reversalOfVoucherId &&
    voucher.voucherType === "Journal" &&
    voucher.sourceModule === "Retail" &&
    voucher.voucherNumber === number &&
    voucher.locationId === locationId
  );
}

export function hasOtherParty(entry: SackVoucherEntry) {
  return (
    entry.bankAccountId !== null ||
    entry.fixedAssetId !== null ||
    entry.employeeId !== null ||
    entry.customerId !== null ||
    entry.factorySupplierId !== null
  );
}
export function matchesSackPosting(
  marker: { sourceType: string; sourceId: string; voucherId: number | null } | undefined,
  sourceType: string,
  sackId: number,
  voucherId: number | null
) {
  return (
    !!marker && marker.sourceType === sourceType && marker.sourceId === String(sackId) && marker.voucherId === voucherId
  );
}

export function matchesSackTransferSides(
  entries: SackVoucherEntry[],
  debitAccount: number,
  creditAccount: number,
  amount: InstanceType<typeof MoneyDecimal>
) {
  const debit = entries.find((l) => l.ledgerAccountId === debitAccount),
    credit = entries.find((l) => l.ledgerAccountId === creditAccount);
  const val = (s: string | null) => new MoneyDecimal(s ?? "0");
  return (
    entries.length === 2 &&
    !!debit &&
    !!credit &&
    val(debit.debitAmount).eq(amount) &&
    val(debit.creditAmount).isZero() &&
    val(credit.creditAmount).eq(amount) &&
    val(credit.debitAmount).isZero()
  );
}

export function matchesPostedSackJournal(voucher: SackVoucher, number: string, locationId: number, date: string) {
  return matchesSackJournalHeader(voucher, number, locationId) && String(voucher.voucherDate).slice(0, 10) === date;
}
