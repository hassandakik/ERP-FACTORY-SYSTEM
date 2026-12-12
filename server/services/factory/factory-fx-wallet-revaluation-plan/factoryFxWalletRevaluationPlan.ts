import { MoneyDecimal, sumMoney, toMoney, type MoneyInput } from "../../../lib/money";
import type { VoucherEntryInsertFields } from "../../accounting/account/accountingTypes";
import { walletCurrentUsd, type FxAgentWalletState } from "../fxAgentWalletState";
import {
  FACTORY_FX_RATE_REQUIRED,
  FACTORY_FX_FUTURE_REVALUATION,
  FACTORY_FX_DUPLICATE_REVALUATION,
  FACTORY_FX_LEDGER_MISMATCH,
  FACTORY_FX_INVALID_AMOUNT,
  FACTORY_FX_COUNTER_IS_WALLET,
} from "./factoryFxWalletRevaluationMessages";

export const FACTORY_WALLET_REVALUATION_SOURCE = "factory-fx-wallet-revaluation";

export interface WalletRevaluationRecord {
  voucherId: number;
  date: string;
  adjustmentUsd: string;
}

export interface WalletRevaluationPlan {
  currentUsd: string;
  /** The new contribution for this date, NOT the full current balance. */
  adjustmentUsd: string;
  retireVoucherId: number | null;
  changed: boolean;
}

/**
 * Keep the original native ledger basis distinct from posted USD-only FX.
 * A same-day save replaces one current journal. Older dated journals remain
 * intact; today's journal accounts only for the residual needed after them.
 */
export function planFactoryWalletRevaluation(input: {
  state: FxAgentWalletState;
  postedUsd: MoneyInput;
  preciseUsd: MoneyInput;
  roundingOnly: boolean;
  rateUsdPerEur: string;
  date: string;
  revaluations: readonly WalletRevaluationRecord[];
}): WalletRevaluationPlan {
  const rate = new MoneyDecimal(input.rateUsdPerEur);
  if (!rate.isFinite() || rate.lte(0)) throw new Error(FACTORY_FX_RATE_REQUIRED);
  if (input.revaluations.some((row) => row.date > input.date)) {
    throw new Error(FACTORY_FX_FUTURE_REVALUATION);
  }
  const currentRows = input.revaluations.filter((row) => row.date === input.date);
  if (currentRows.length > 1) throw new Error(FACTORY_FX_DUPLICATE_REVALUATION);
  const allPosted = sumMoney(input.revaluations.map((row) => row.adjustmentUsd));
  const book = toMoney(input.state.totalBookUsd);
  const posted = toMoney(input.postedUsd).toDecimalPlaces(2);
  const precise = toMoney(input.preciseUsd);
  if (
    precise.minus(allPosted).minus(book).abs().gt("0.01") ||
    (!input.roundingOnly && posted.minus(allPosted).minus(book).abs().gt("0.01"))
  ) {
    throw new Error(FACTORY_FX_LEDGER_MISMATCH);
  }
  const today = currentRows[0];
  const todayAmount = toMoney(today?.adjustmentUsd);
  const target = toMoney(walletCurrentUsd(input.state, rate.toFixed()));
  const desired = target.minus(posted.minus(todayAmount)).toDecimalPlaces(2);
  const changed = !desired.eq(todayAmount);
  return {
    currentUsd: target.toFixed(2),
    adjustmentUsd: desired.toFixed(2),
    retireVoucherId: changed && today ? today.voucherId : null,
    changed,
  };
}

/** Balanced journal, exactly zero native EUR movement on the wallet line. */
export function buildFactoryWalletRevaluationEntries(input: {
  walletLedgerId: number;
  fxLedgerId: number;
  adjustmentUsd: string;
  rateUsdPerEur: string;
}): VoucherEntryInsertFields[] {
  const amount = new MoneyDecimal(input.adjustmentUsd);
  const rate = new MoneyDecimal(input.rateUsdPerEur);
  if (!rate.isFinite() || rate.lte(0) || !amount.isFinite() || !amount.eq(amount.toDecimalPlaces(2))) {
    throw new Error(FACTORY_FX_INVALID_AMOUNT);
  }
  if (input.walletLedgerId === input.fxLedgerId) throw new Error(FACTORY_FX_COUNTER_IS_WALLET);
  if (amount.isZero()) return [];
  const value = amount.abs().toFixed(2);
  const debit = amount.gt(0) ? value : "0";
  const credit = amount.gt(0) ? "0" : value;
  return [
    {
      ledgerAccountId: input.walletLedgerId,
      debitAmount: debit,
      creditAmount: credit,
      baseDebitAmount: debit,
      baseCreditAmount: credit,
      transactionCurrency: "EUR",
      transactionDebitAmount: "0",
      transactionCreditAmount: "0",
      historicalExchangeRate: new MoneyDecimal(1).div(rate).toFixed(10),
      rateConvention: "BASE_ONLY_REVALUATION",
      narration: `EUR wallet valuation at ${rate.toFixed()} USD/EUR (no EUR movement)`,
    },
    {
      ledgerAccountId: input.fxLedgerId,
      debitAmount: credit,
      creditAmount: debit,
      baseDebitAmount: credit,
      baseCreditAmount: debit,
      transactionCurrency: "USD",
      transactionDebitAmount: credit,
      transactionCreditAmount: debit,
      historicalExchangeRate: "1.0000000000",
      rateConvention: "IDENTITY",
      narration: "Unrealized FX gain/loss on EUR wallet",
    },
  ];
}
