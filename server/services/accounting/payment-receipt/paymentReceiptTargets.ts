import type { VoucherEntryInsertFields } from "../account/accountingTypes";
import { PostingValidationError } from "../centralPostingEngine";
import type { BuildPaymentReceiptPostingInput } from "./paymentReceiptPosting";

export function resolvePostingTargets(
  voucherType: "Payment" | "Receipt",
  liabilityPaymentAccount: boolean,
  paymentTarget: VoucherEntryInsertFields,
  contraTarget: VoucherEntryInsertFields
) {
  const drTarget =
    voucherType === "Payment"
      ? liabilityPaymentAccount
        ? paymentTarget
        : contraTarget
      : liabilityPaymentAccount
        ? contraTarget
        : paymentTarget;
  const crTarget =
    voucherType === "Payment"
      ? liabilityPaymentAccount
        ? contraTarget
        : paymentTarget
      : liabilityPaymentAccount
        ? paymentTarget
        : contraTarget;
  return { drTarget, crTarget };
}

export function validatePosting(input: BuildPaymentReceiptPostingInput) {
  if (!Number.isInteger(input.companyId) || input.companyId <= 0) {
    throw new PostingValidationError("POSTING_COMPANY_INVALID", "A valid companyId is required");
  }
  if (input.voucherType !== "Payment" && input.voucherType !== "Receipt") {
    throw new PostingValidationError("POSTING_VOUCHER_TYPE_INVALID", "voucherType must be Payment or Receipt");
  }
  if (!input.voucherDate || !Array.isArray(input.entries) || input.entries.length === 0) {
    throw new PostingValidationError(
      "POSTING_ENTRIES_REQUIRED",
      "A Payment/Receipt requires a date and at least one line"
    );
  }
  return input.voucherType;
}
