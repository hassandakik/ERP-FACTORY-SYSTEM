import type { EntryRow } from "./partyOpenItemServiceValidateOpenItemTarget";
import Decimal from "decimal.js";
import { type PartyOpenItemTarget } from "./partyOpenItemServiceValidateOpenItemTarget";

export function calculateOverdueDays(dueDate: string | null, outstanding: Decimal, asOfBusinessDate: string) {
  const overdueDays =
    dueDate && outstanding.gt(0) && dueDate < asOfBusinessDate
      ? Math.max(
          0,
          Math.round((Date.parse(asOfBusinessDate + "T00:00:00Z") - Date.parse(dueDate + "T00:00:00Z")) / 86400000)
        )
      : null;
  return overdueDays;
}

export function invoiceDueDate(
  party: { opening_balance: string | null; opening_balance_side: string | null; payment_terms_days: number | null },
  entry: EntryRow,
  isCharge: boolean,
  target: PartyOpenItemTarget
) {
  const days = Number(party.payment_terms_days);
  const invoiceLike = /^(sales?|invoice)$/i.test(String(entry.voucher_type).trim());
  const dueDate =
    isCharge &&
    target.domain === "customer" &&
    invoiceLike &&
    party.payment_terms_days !== null &&
    Number.isInteger(days) &&
    days >= 0 &&
    days <= 3650
      ? new Date(Date.parse(String(entry.booked_on).slice(0, 10) + "T00:00:00Z") + days * 86400000)
          .toISOString()
          .slice(0, 10)
      : null;
  return dueDate;
}
