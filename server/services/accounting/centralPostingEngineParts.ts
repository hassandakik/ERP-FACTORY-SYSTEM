// Extracted from ./centralPostingEngine.ts
import Decimal from "decimal.js";
import { PostingValidationError } from "./postingValidationError";
import {
  requiredText,
  amount,
  hasSupportedPostingTargetShape,
  isVerifiedMixedZmwCashTransfer,
  ZMW_CASH_EXCHANGE_CENT_TOLERANCE,
  isForeignCurrencyRequest,
  FX_CONVERSION_NOISE_PER_LINE,
  foreignTransactionCurrencyUnbalanced,
  type CentralPostingRequest,
  type ValidatedPostingTotals,
} from "./centralPostingEngineHelpers";

export function validateCentralPostingRequest(request: CentralPostingRequest): ValidatedPostingTotals {
  const { voucher, entries, source } = request;

  if (!Number.isInteger(voucher.companyId) || voucher.companyId <= 0) {
    throw new PostingValidationError("POSTING_COMPANY_INVALID", "A valid companyId is required");
  }
  // Phase 22 A: an omitted number is allocated by the engine (voucherNumbering.ts).
  if (voucher.voucherNumber !== undefined && voucher.voucherNumber !== null) {
    requiredText(voucher.voucherNumber, "voucherNumber");
  }
  requiredText(voucher.voucherType, "voucherType");
  requiredText(voucher.voucherDate, "voucherDate");
  requiredText(source.sourceType, "sourceType");
  requiredText(source.sourceId, "sourceId");
  requiredText(source.idempotencyKey, "idempotencyKey");

  if (!Array.isArray(entries) || entries.length < 2) {
    throw new PostingValidationError("POSTING_ENTRIES_REQUIRED", "A balanced voucher requires at least two entries");
  }

  let debitTotal = new Decimal(0);
  let creditTotal = new Decimal(0);

  entries.forEach((entry, index) => {
    const debit = amount(entry.debitAmount, "debitAmount", index);
    const credit = amount(entry.creditAmount, "creditAmount", index);

    if (!hasSupportedPostingTargetShape(entry)) {
      throw new PostingValidationError(
        "POSTING_TARGET_INVALID",
        `Entry ${index + 1} must reference one accounting target or a verified customer and linked ledger pair`
      );
    }
    if (debit.isZero() === credit.isZero()) {
      throw new PostingValidationError(
        "POSTING_ENTRY_SIDE_INVALID",
        `Entry ${index + 1} must contain either a debit or a credit, but not both`
      );
    }

    debitTotal = debitTotal.plus(debit);
    creditTotal = creditTotal.plus(credit);
  });

  // Phase 22 A, D3: a foreign-currency voucher converted line by line may
  // differ in its 6 dp base by conversion noise (at most 0.000001 per line);
  // the engine's ROUNDING line absorbs it with the 2 dp rounding remainder.
  const baseDrift = debitTotal.minus(creditTotal).abs();
  const conversionNoiseAllowed = isVerifiedMixedZmwCashTransfer(request)
    ? ZMW_CASH_EXCHANGE_CENT_TOLERANCE
    : isForeignCurrencyRequest(request)
      ? FX_CONVERSION_NOISE_PER_LINE.times(entries.length)
      : new Decimal(0);
  if (foreignTransactionCurrencyUnbalanced(entries)) {
    throw new PostingValidationError("POSTING_UNBALANCED", "Voucher is not balanced in its transaction currency");
  }
  if (debitTotal.isZero() || baseDrift.gt(conversionNoiseAllowed)) {
    throw new PostingValidationError(
      "POSTING_UNBALANCED",
      `Voucher is not balanced: debit=${debitTotal.toFixed()} credit=${creditTotal.toFixed()}`
    );
  }

  let declaredTotal: Decimal;
  try {
    declaredTotal = new Decimal(voucher.totalAmount);
  } catch {
    throw new PostingValidationError("POSTING_TOTAL_INVALID", "totalAmount is invalid");
  }
  const hasPostingTotalMismatch = () => !declaredTotal.isFinite() || declaredTotal.isNegative() || !declaredTotal.equals(debitTotal);
  if (hasPostingTotalMismatch()) {
    throw new PostingValidationError(
      "POSTING_TOTAL_MISMATCH",
      `totalAmount must equal the balanced debit total (${debitTotal.toFixed()})`
    );
  }
  return {
    debitTotal: debitTotal.toFixed(),
    creditTotal: creditTotal.toFixed(),
  };
}
