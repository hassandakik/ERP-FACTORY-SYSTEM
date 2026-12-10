// Extracted from ./fxRevaluationCorrection.ts
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import type { VoucherEntryInsertFields } from "../account/accountingTypes";
import {
  applyFxUsdAdjustmentOverrides,
  FxUsdAdjustmentOverrideError,
  type FxUsdAdjustmentOverride,
} from "./fxCorrectionAmountOverrides";
import { postedFxRevaluationAdjustmentUsd } from "../shared/fxRevaluationAmount";
import { FX_REVALUATION_RATE_CONVENTION } from "../fxRevaluationPosting";
import type { loadFxCorrectionSource } from "./loadFxCorrectionSource";
import { foreignPerUsd, FxCorrectionError } from "./loadFxCorrectionSource";

export type FxCorrectionLine = {
  accountKind: "ledger" | "bank" | "customer";
  accountId: number;
  accountName: string;
  currency: string;
  adjustmentUsd: string;
  automaticAdjustmentUsd: string;
  manuallyOverridden: boolean;
};

export type FxCorrectionPreview = {
  status: "ready" | "blocked";
  originalVoucherId: number;
  originalVoucherNumber: string;
  originalDate: string;
  targetDate: string;
  reversalDate: string;
  originalUsdTotal: string;
  correctedUsdTotal: string;
  netGainUsd: string;
  lines: FxCorrectionLine[];
  blockers: string[];
  previewKey: string | null;
};

export function buildFxCorrectionPreview(
  {
    valuation,
    blockers,
    rates,
    targetDate,
    source,
    originalDate,
    reversalDate,
    originalEntries,
    today,
  }: Pick<
    Awaited<ReturnType<typeof loadFxCorrectionSource>>,
    | "valuation"
    | "blockers"
    | "rates"
    | "targetDate"
    | "source"
    | "originalDate"
    | "reversalDate"
    | "originalEntries"
    | "today"
  >,
  amountOverrides: readonly FxUsdAdjustmentOverride[],
  voucherId: number
) {
  const lines: Omit<FxCorrectionLine, "automaticAdjustmentUsd" | "manuallyOverridden">[] = [];
  const entries: VoucherEntryInsertFields[] = [];
  for (const account of valuation.accounts) {
    if (account.deleted || !["cash_bank", "customer", "loan"].includes(account.eligibility)) continue;
    const foreign = Object.entries(account.nativeBalancesByCurrency)
      .filter(([currency, amount]) => currency !== "USD" && !new Decimal(amount).isZero())
      .sort((a, b) => new Decimal(b[1]).abs().comparedTo(new Decimal(a[1]).abs()));
    if (!foreign.length) continue;
    if (account.provisional || account.currentTranslatedUsd === null || account.translationDifferenceUsd === null) {
      blockers.push("Cannot verify historical monetary balance for " + account.name);
      continue;
    }
    const currency = foreign[0][0];
    const rate = rates.get(currency);
    if (!rate) {
      blockers.push("Historic rate missing for " + currency + " on " + targetDate);
      continue;
    }
    const delta = new Decimal(postedFxRevaluationAdjustmentUsd(account.currentTranslatedUsd, account.bookClosingUsd));
    if (delta.abs().lt("0.01")) continue;
    const amount = delta.abs().toFixed(2),
      debit = delta.gt(0);
    const entry: VoucherEntryInsertFields = {
      debitAmount: debit ? amount : "0",
      creditAmount: debit ? "0" : amount,
      narration: "FX revaluation: " + currency + " " + foreign[0][1] + " at " + foreignPerUsd(rate) + " per USD",
      transactionCurrency: currency,
      transactionDebitAmount: "0",
      transactionCreditAmount: "0",
      baseDebitAmount: debit ? amount : "0",
      baseCreditAmount: debit ? "0" : amount,
      historicalExchangeRate: foreignPerUsd(rate),
      rateConvention: FX_REVALUATION_RATE_CONVENTION,
    };
    if (account.accountKind === "bank") entry.bankAccountId = account.id;
    else if (account.accountKind === "customer") {
      entry.customerId = account.id;
      if (account.linkedLedgerId != null) entry.ledgerAccountId = account.linkedLedgerId;
    } else entry.ledgerAccountId = account.id;
    entries.push(entry);
    lines.push({
      accountKind: account.accountKind,
      accountId: account.id,
      accountName: account.name,
      currency,
      adjustmentUsd: delta.toFixed(2),
    });
  }
  // Overrides may alter USD book valuation only, not the original CFA quantity,
  // FX currency, account, rate or native debit/credit. The counter-entry is
  // always derived afresh from the final signed account adjustments.
  let revisedLines: FxCorrectionLine[];
  try {
    revisedLines = applyFxUsdAdjustmentOverrides(lines, amountOverrides);
  } catch (error) {
    if (error instanceof FxUsdAdjustmentOverrideError) {
      throw new FxCorrectionError(400, error.code, error.message);
    }
    throw error;
  }
  const revisedEntries = entries.flatMap((entry, index) => {
    const line = revisedLines[index];
    const delta = new Decimal(line.adjustmentUsd);
    if (delta.isZero()) return [];
    const amount = delta.abs().toFixed(2);
    const debit = delta.gt(0);
    return [
      {
        ...entry,
        debitAmount: debit ? amount : "0",
        creditAmount: debit ? "0" : amount,
        baseDebitAmount: debit ? amount : "0",
        baseCreditAmount: debit ? "0" : amount,
        narration: line.manuallyOverridden
          ? "Manual USD FX valuation override: " + (entry.narration ?? "")
          : entry.narration,
      },
    ];
  });
  const net = revisedLines.reduce((total, line) => total.plus(line.adjustmentUsd), new Decimal(0));
  if (!revisedEntries.length) blockers.push("At least one nonzero USD adjustment is required.");
  if (!lines.length) blockers.push("No eligible historical FX adjustment was found on the selected date.");
  const base = {
    originalVoucherId: voucherId,
    originalVoucherNumber: source.voucher_number,
    originalDate,
    targetDate,
    reversalDate,
    originalUsdTotal: new Decimal(source.total_amount).toFixed(2),
    correctedUsdTotal: Decimal.max(
      revisedEntries.reduce((sum, e) => sum.plus(e.debitAmount ?? "0"), new Decimal(0)),
      revisedEntries.reduce((sum, e) => sum.plus(e.creditAmount ?? "0"), new Decimal(0))
    ).toFixed(2),
    netGainUsd: net.toFixed(2),
    lines: revisedLines,
    blockers: [...new Set(blockers)],
  };
  const previewKey = base.blockers.length
    ? null
    : createHash("sha256")
        .update(
          JSON.stringify({
            base,
            originalEntries,
            accounts: valuation.accounts,
            rates: valuation.rates,
            today,
          })
        )
        .digest("hex");
  const preview: FxCorrectionPreview = {
    ...base,
    status: previewKey ? "ready" : "blocked",
    previewKey,
  };
  return { preview, entries: revisedEntries };
}
