import { toIsoLocalDate } from "@/lib/format/dates";
import Decimal from "decimal.js";
import type { VoucherFormData } from "./voucherTypes";
import type { JournalFormData } from "./journalform/types";

type Entry = VoucherFormData["entries"][number];

export type SplitEditorSource = {
  date: string;
  total: string;
  cashAccountType: string;
  cashAccountId: number;
  expenseAccountId: number;
  description: string;
  supported: boolean;
};

function entered(entry: Entry) {
  return entry.accountId > 0 || !!entry.amount?.trim() || !!entry.narration?.trim();
}

function description(notes: string | undefined, lines: (string | undefined)[], fallback: string) {
  return [...new Set([notes, ...lines].map((value) => value?.trim()).filter(Boolean))].join(" · ") || fallback;
}

export function paymentSplitSource(data: VoucherFormData): SplitEditorSource {
  const entries = data.entries.filter(entered);
  const line = entries[0];
  return {
    date: toIsoLocalDate(data.voucherDate),
    total: line?.amount ?? "",
    cashAccountType: data.paymentAccountType,
    cashAccountId: data.paymentAccountId,
    expenseAccountId: line?.accountId ?? 0,
    description: description(data.notes, [data.paymentAccountNarration, line?.narration], line?.accountName ?? ""),
    supported: !data.optional && entries.length === 1 && line.accountType === "ledger",
  };
}

function equalAmounts(a: string, b: string) {
  try {
    return new Decimal(a).eq(b);
  } catch {
    return false;
  }
}

export function journalSplitSource(data: JournalFormData): SplitEditorSource {
  const entries = data.entries.filter(entered);
  const debit = entries.find((line) => line.type === "DR");
  const credit = entries.find((line) => line.type === "CR");
  return {
    date: toIsoLocalDate(data.voucherDate),
    total: debit?.amount ?? "",
    cashAccountType: credit?.accountType ?? "",
    cashAccountId: credit?.accountId ?? 0,
    expenseAccountId: debit?.accountId ?? 0,
    description: description(data.notes, [debit?.narration, credit?.narration], debit?.accountName ?? ""),
    supported:
      !data.optional &&
      entries.length === 2 &&
      debit?.accountType === "ledger" &&
      !!credit &&
      equalAmounts(debit.amount, credit.amount),
  };
}
