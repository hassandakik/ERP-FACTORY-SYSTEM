import type { BaseSyntheticEvent } from "react";
import type { SubmitHandler, UseFormReturn } from "react-hook-form";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";

type Entry = VoucherFormData["entries"][number];

/** A line with no account and no amount, such as the one Tab opens after the last amount. */
function isBlankEntry(entry: Entry): boolean {
  return !(entry.accountId > 0) && !String(entry.amount ?? "").trim();
}

/**
 * Submit the voucher form without its blank lines. Tab and Enter on the last
 * amount open a new empty line, and the form schema requires an account and an
 * amount on every line, so that line alone used to block Save with
 * "Amount required". Blank lines carry nothing to post, so they are dropped
 * before validation; at least one line is always kept for the schema to judge.
 */
export function submitWithoutBlankEntries(
  form: UseFormReturn<VoucherFormData>,
  onSubmit: SubmitHandler<VoucherFormData>
) {
  return (event?: BaseSyntheticEvent) => {
    const entries = form.getValues("entries") ?? [];
    const kept = entries.filter((entry) => !isBlankEntry(entry));
    if (kept.length > 0 && kept.length < entries.length) form.setValue("entries", kept);
    return form.handleSubmit(onSubmit)(event);
  };
}
