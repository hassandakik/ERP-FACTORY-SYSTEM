// Extracted from ./manualFxCorrectionPreflight.ts

export interface ManualFxCorrectionCandidate {
  accountKey: string;
  accountName: string;
  bookClosingUsd: string;
  /** Book after excluding the legacy native-USD FX movement. */
  bookBeforeManualUsd: string;
  /** Current-rate USD after hypothetically reversing the manual native-USD movement. */
  translatedAfterManualReversalUsd: string;
  currentTranslatedUsd: string;
  nativeBalancesByCurrency: Record<string, string>;
  expectedBaseOnlyAdjustmentUsd: string;
}

export interface ManualFxCorrectionPreflight {
  companyId: number;
  voucherId: number;
  voucherNumber: string | null;
  voucherDate: string | null;
  businessDate: string;
  rateEvidence: Array<{ currency: string; rate: string; direction: string; effectiveDate: string }>;
  status: "not_found" | "blocked" | "requires_review" | "ready_for_review" | "already_reversed";
  /** Machine-readable blockers, never silent accounting guesses. */
  blockers: string[];
  manualFxCounterDebitUsd: string;
  manualCashMovementUsd: string;
  fxCounterAccount: { id: number; code: string; type: string } | null;
  candidates: ManualFxCorrectionCandidate[];
  candidateNetAdjustmentUsd: string;
  /** This preview is never an authority to mutate financial records. */
  readOnly: true;
}

export function classifyManualFxCorrectionPreflight(input: {
  found: boolean;
  sourceType: string | null;
  deleted: boolean;
  optional: boolean;
  reversed: boolean;
  reversalOfVoucherId: number | null;
  fxCounterType: string | null;
  monetaryMovementCount: number;
  otherLegacyVoucherCount: number;
  unresolvedAccountCount: number;
  baseCurrency: string;
  nonEmptyCandidates: boolean;
  amountsReconcile: boolean;
}): { status: ManualFxCorrectionPreflight["status"]; blockers: string[] } {
  if (!input.found) return { status: "not_found", blockers: ["VOUCHER_NOT_FOUND"] };
  const blockers: string[] = [];
  if (input.deleted || input.optional || input.reversalOfVoucherId !== null)
    blockers.push("VOUCHER_NOT_ACTIVE_OR_ORIGINAL");
  if (input.sourceType !== "manual-journal") blockers.push("VOUCHER_NOT_MANUAL_JOURNAL");
  if (input.fxCounterType === null) blockers.push("FX_COUNTER_ACCOUNT_MISSING");
  else if (input.fxCounterType !== "Indirect Expense") blockers.push("FX_ACCOUNT_RECLASSIFICATION_REQUIRED");
  if (input.monetaryMovementCount === 0) blockers.push("LEGACY_NATIVE_USD_LINES_MISSING");
  if (input.baseCurrency !== "USD") blockers.push("BASE_CURRENCY_NOT_USD");
  if (input.unresolvedAccountCount > 0) blockers.push("MONETARY_FX_UNRESOLVED");
  if (input.otherLegacyVoucherCount > 0) blockers.push("OTHER_MANUAL_FX_VOUCHERS");
  if (!input.nonEmptyCandidates) blockers.push("NO_FX_CORRECTION_CANDIDATES");
  if (!input.amountsReconcile) blockers.push("FX_CORRECTION_AMOUNT_MISMATCH");
  if (input.reversed) return { status: "already_reversed", blockers };
  if (blockers.some((code) => code !== "FX_ACCOUNT_RECLASSIFICATION_REQUIRED")) {
    return { status: "blocked", blockers };
  }
  return {
    status: blockers.length ? "requires_review" : "ready_for_review",
    blockers,
  };
}
