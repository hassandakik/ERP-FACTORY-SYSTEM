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
  bookOverrideKeys: string[];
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
  if (targetDate === originalDate) {
    appendOriginalFxLines({ originalEntries, valuation, blockers }, lines, entries);
  } else {
    appendRevaluedLines({ valuation, rates, targetDate, blockers }, lines, entries);
  }
  // Overrides may alter USD book valuation only, not the original foreign-currency quantity,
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
    bookOverrideKeys:
      targetDate === originalDate
        ? [
            ...new Set([
              ...valuation.accounts
                .filter((account) => account.manualFxBookOverride)
                .map((account) => account.accountKey),
              ...revisedLines
                .filter((line) => line.manuallyOverridden)
                .map((line) => line.accountKind + ":" + line.accountId),
            ]),
          ].sort()
        : [],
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

function buildEntry(
  debit: boolean,
  amount: string,
  currency: string,
  foreign: [string, string][],
  rate: Parameters<typeof foreignPerUsd>[0]
): VoucherEntryInsertFields {
  return {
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
}

function hasInvalidPostedAmounts(debit: Decimal, credit: Decimal, delta: Decimal) {
  return (
    !debit.isFinite() ||
    !credit.isFinite() ||
    debit.lt(0) ||
    credit.lt(0) ||
    (debit.gt(0) && credit.gt(0)) ||
    delta.isZero() ||
    !delta.eq(delta.toDecimalPlaces(2))
  );
}

type FxSource = Awaited<ReturnType<typeof loadFxCorrectionSource>>;
type AdjustmentDraft = Omit<FxCorrectionLine, "automaticAdjustmentUsd" | "manuallyOverridden">;
function appendOriginalFxLines(
  { originalEntries, valuation, blockers }: Pick<FxSource, "originalEntries" | "valuation" | "blockers">,
  lines: AdjustmentDraft[],
  entries: VoucherEntryInsertFields[]
) {
  // Do not recalculate against the post-revaluation closing: it already includes
  // the original journal. Retain all original account targets and signed USD
  // amounts; only the explicitly edited amounts are replaced.
  const seen = new Set<string>();
  for (const sourceLine of originalEntries) {
    if (sourceLine.rate_convention !== FX_REVALUATION_RATE_CONVENTION) continue;
    const kind = sourceLine.customer_id != null ? "customer" : sourceLine.bank_account_id != null ? "bank" : "ledger";
    const id = sourceLine.customer_id ?? sourceLine.bank_account_id ?? sourceLine.ledger_account_id;
    const key = kind + ":" + id;
    const account = valuation.accounts.find((row) => row.accountKind === kind && row.id === id);
    if (
      !account ||
      id == null ||
      account.deleted ||
      !["cash_bank", "customer", "loan"].includes(account.eligibility) ||
      seen.has(key) ||
      (kind === "customer" && account.linkedLedgerId !== sourceLine.ledger_account_id)
    ) {
      blockers.push("Cannot verify original FX account " + key);
      continue;
    }
    seen.add(key);
    if (
      sourceLine.base_debit_amount == null ||
      sourceLine.base_credit_amount == null ||
      !sourceLine.transaction_currency ||
      !sourceLine.historical_exchange_rate
    ) {
      blockers.push("An original FX line is missing its posted USD or currency amounts.");
      continue;
    }
    const debit = new Decimal(sourceLine.base_debit_amount);
    const credit = new Decimal(sourceLine.base_credit_amount);
    const delta = debit.minus(credit);
    if (hasInvalidPostedAmounts(debit, credit, delta)) {
      blockers.push("An original FX line has invalid posted USD amounts.");
      continue;
    }
    entries.push(originalFxEntry(sourceLine, debit, credit));
    lines.push({
      accountKind: kind,
      accountId: id,
      accountName: account.name,
      currency: sourceLine.transaction_currency,
      adjustmentUsd: delta.toFixed(2),
    });
  }
}
function originalFxEntry(
  sourceLine: FxSource["originalEntries"][number],
  debit: Decimal,
  credit: Decimal
): VoucherEntryInsertFields {
  return {
    ...(sourceLine.ledger_account_id != null ? { ledgerAccountId: sourceLine.ledger_account_id } : {}),
    ...(sourceLine.bank_account_id != null ? { bankAccountId: sourceLine.bank_account_id } : {}),
    ...(sourceLine.customer_id != null ? { customerId: sourceLine.customer_id } : {}),
    debitAmount: debit.toFixed(2),
    creditAmount: credit.toFixed(2),
    baseDebitAmount: debit.toFixed(2),
    baseCreditAmount: credit.toFixed(2),
    transactionCurrency: sourceLine.transaction_currency,
    transactionDebitAmount: "0",
    transactionCreditAmount: "0",
    historicalExchangeRate: sourceLine.historical_exchange_rate,
    rateConvention: FX_REVALUATION_RATE_CONVENTION,
    narration: sourceLine.narration ?? "FX revaluation amount correction",
  };
}
function appendRevaluedLines(
  { valuation, rates, targetDate, blockers }: Pick<FxSource, "valuation" | "rates" | "targetDate" | "blockers">,
  lines: AdjustmentDraft[],
  entries: VoucherEntryInsertFields[]
) {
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
    const entry: VoucherEntryInsertFields = buildEntry(debit, amount, currency, foreign, rate);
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
}
