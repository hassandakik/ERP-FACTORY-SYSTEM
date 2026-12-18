import {
  money,
  targetKey,
  isFxCounter,
  aggregate,
  sameAdjustments,
  checkBalances,
  hasInvalidOffset,
  classifyOriginal,
  inspectCounterLines,
  checkOriginalStatus,
} from "./fxCorrectionChecks";
/**
 * Phase 4: verify the complete, reviewed correction without changing books.
 *
 * The existing Admin/Owner account editor, exact voucher reversal and FX
 * posting services own the writes. This checker never bypasses their audit,
 * period, or company protections and NEVER initiates a posting.
 */

export type FxRepairAuditLine = {
  voucherId: number;
  lineId: number;
  ledgerId: number | null;
  bankId: number | null;
  customerId: number | null;
  debitUsd: string;
  creditUsd: string;
  currency: string | null;
  nativeDebit: string | null;
  nativeCredit: string | null;
  rateConvention: string | null;
  accountCode: string | null;
  accountName: string | null;
  accountType: string | null;
};
export type FxRepairAuditVoucher = {
  id: number;
  voucherNumber: string;
  sourceType: string | null;
  reversalOfVoucherId: number | null;
  deleted: boolean;
  optional: boolean;
  lines: FxRepairAuditLine[];
};
export type FxRepairAuditBalance = {
  accountKey: string;
  bookClosingUsd: string;
  currentTranslatedUsd: string | null;
  nativeBalancesByCurrency: Record<string, string>;
  provisional: boolean;
};
export type FxRepairAuditResult = {
  status: "blocked" | "reclassify_fx_account" | "reverse_original" | "post_base_only" | "verified";
  blockers: string[];
  originalVoucherId: number;
  originalVoucherNumber: string | null;
  reversalVoucherId: number | null;
  replacementVoucherId: number | null;
  originalFxLossUsd: string;
  matchedAccountAdjustmentsUsd: Record<string, string>;
  untouchedNativeForeignBalances: Record<string, Record<string, string>>;
  readonly: true;
};

function lineIdentity(line: FxRepairAuditLine, mirror = false): string {
  return JSON.stringify([
    line.ledgerId,
    line.bankId,
    line.customerId,
    line.currency,
    line.rateConvention,
    money(mirror ? line.creditUsd : line.debitUsd).toFixed(2),
    money(mirror ? line.debitUsd : line.creditUsd).toFixed(2),
    money(mirror ? (line.nativeCredit ?? "0") : (line.nativeDebit ?? "0")).toFixed(2),
    money(mirror ? (line.nativeDebit ?? "0") : (line.nativeCredit ?? "0")).toFixed(2),
  ]);
}
export function reversalMirrorsOriginal(
  original: readonly FxRepairAuditLine[],
  reversal: readonly FxRepairAuditLine[]
): boolean {
  if (original.length !== reversal.length || original.length < 2) return false;
  const copies = new Map<string, number>();
  for (const line of original) {
    const key = lineIdentity(line, true);
    copies.set(key, (copies.get(key) ?? 0) + 1);
  }
  for (const line of reversal) {
    const key = lineIdentity(line);
    const previous = copies.get(key) ?? 0;
    if (previous === 0) return false;
    copies.set(key, previous - 1);
  }
  return [...copies.values()].every((count) => count === 0);
}

/**
 * All monetary proof comes from posted voucher lines and translated closing
 * balances. Never infer that an unrelated journal with a similar memo repairs
 * the original, and never count native-currency-changing lines as a correction.
 */
export function assessManualFxCorrection(input: {
  originalVoucherId: number;
  original: FxRepairAuditVoucher | null;
  reversals: readonly FxRepairAuditVoucher[];
  automaticFxVouchers: readonly FxRepairAuditVoucher[];
  balances: readonly FxRepairAuditBalance[];
}): FxRepairAuditResult {
  const { original, reversals, automaticFxVouchers, balances } = input;
  const blockers: string[] = [];
  const base: FxRepairAuditResult = {
    status: "blocked",
    blockers,
    originalVoucherId: input.originalVoucherId,
    originalVoucherNumber: original?.voucherNumber ?? null,
    reversalVoucherId: null,
    replacementVoucherId: null,
    originalFxLossUsd: "0.00",
    matchedAccountAdjustmentsUsd: {},
    untouchedNativeForeignBalances: {},
    readonly: true,
  };
  if (!original || original.id !== input.originalVoucherId) {
    blockers.push("ORIGINAL_VOUCHER_NOT_FOUND");
    return base;
  }
  checkOriginalStatus(original, blockers);
  const { counter, originalByTarget, originalLoss } = inspectCounterLines(original, blockers, base);
  if (counter && counter.accountType !== "Indirect Expense") {
    // Only reviewed account editing can repair this. This verifier never edits.
    return classifyOriginal(blockers, base);
  }
  if (blockers.length) return base;
  const liveReversals = reversals.filter((v) => !v.deleted && !v.optional);
  if (liveReversals.length > 1) {
    blockers.push("MULTIPLE_ACTIVE_REVERSALS");
    return base;
  }
  const reversal = liveReversals[0];
  if (!reversal) return { ...base, status: "reverse_original" };
  base.reversalVoucherId = reversal.id;
  if (isInvalidReversal(reversal, original)) {
    blockers.push("REVERSAL_DOES_NOT_EXACTLY_CANCEL_ORIGINAL");
    return base;
  }
  // Every automatic candidate must be a properly sourced, active journal.
  // Reject a duplicate matching correction even if one journal is valid.
  const candidates = automaticFxVouchers.filter((v) => !v.deleted && !v.optional);
  const matching: FxRepairAuditVoucher[] = [];
  const updateMatching = () => {
    for (const voucher of candidates) {
      // Only a journal posted after the exact reversal can certify recovery.
      // An earlier FX journal is historical exposure, not this correction.
      if (voucher.id <= reversal.id || voucher.sourceType !== "fx-unrealized-revaluation") continue;
      const baseLines = voucher.lines.filter((line) => line.rateConvention === "BASE_ONLY_REVALUATION");
      if (baseLines.length !== originalByTarget.size) continue;
      if (
        baseLines.some(
          (line) =>
            line.currency === null ||
            line.currency.toUpperCase() === "USD" ||
            money(line.nativeDebit ?? "0")
              .abs()
              .gt(0) ||
            money(line.nativeCredit ?? "0")
              .abs()
              .gt(0)
        )
      )
        continue;
      const byTarget = aggregate(baseLines, () => true);
      if (!sameAdjustments(originalByTarget, byTarget)) continue;
      const offset = voucher.lines.filter(isFxCounter);
      if (hasInvalidOffset(offset, originalLoss, voucher, baseLines)) continue;
      matching.push(voucher);
    }
  };
  updateMatching();
  if (matching.length > 1) {
    blockers.push("DUPLICATE_MATCHING_FX_JOURNALS");
    return base;
  }
  if (!matching.length) {
    // A partial, incompatible or earlier base-only journal on the same cash
    // account is *not* a blank canvas for a second repair. Require review.
    const unsafe = candidates.some((v) =>
      v.lines.some((line) => {
        const key = targetKey(line);
        return key !== null && originalByTarget.has(key);
      })
    );
    if (unsafe) {
      blockers.push("EXISTING_UNRECONCILED_FX_JOURNAL");
      return base;
    }
    return { ...base, status: "post_base_only" };
  }
  base.replacementVoucherId = matching[0].id;
  return checkBalances(balances, originalByTarget, blockers, base);
}

function isInvalidReversal(reversal: FxRepairAuditVoucher, original: FxRepairAuditVoucher) {
  return (
    reversal.reversalOfVoucherId !== original.id ||
    reversal.sourceType !== "voucher-reversal" ||
    !reversalMirrorsOriginal(original.lines, reversal.lines)
  );
}
