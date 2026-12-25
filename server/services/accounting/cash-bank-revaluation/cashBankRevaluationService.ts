import { UNRESOLVED_BUCKET, loadAggregates } from "./cashBankAggregates";
import Decimal from "decimal.js";

import { normalizeCurrencyCode } from "../currencyAmounts";
import { getCashBankTranslationRates } from "../cash-bank-translation-rates/cashBankTranslationRates";
import {
  DP_AMOUNT,
  DP_RATE,
  amount,
  loadAccounts,
  type NativeBalancesByCurrency,
  type CashBankCurrencySummary,
  type AccountRow,
  type AggregateRow,
  type CashBankRevaluationOptions,
  type CashBankAttribution,
} from "./cashBankRevaluationServiceHelpers";
export type {
  NativeBalancesByCurrency,
  CashBankCurrencySummary,
  CashBankAttribution,
  CashBankRevaluationOptions,
} from "./cashBankRevaluationServiceHelpers";

function signedOpeningBalance(account: AccountRow): Decimal {
  // Resolved rows preserve the native amount separately. Legacy unresolved rows
  // have only openingBalance, whose denomination is deliberately unknown.
  const raw = amount(account.openingBalanceNativeAmount ?? account.openingBalance);
  return account.openingBalanceSide === "Cr" ? raw.neg() : raw;
}

function normalizeStoredCurrency(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return normalizeCurrencyCode(value);
  } catch {
    return value.trim().toUpperCase();
  }
}

async function loadAggregatesByAccount(accounts: AccountRow[], companyId: number, attribution: CashBankAttribution) {
  const ledgerIds = accounts.filter((row) => row.accountKind === "ledger").map((row) => row.id);
  const bankIds = accounts.filter((row) => row.accountKind === "bank").map((row) => row.id);
  const [ledgerRows, bankRows] = await Promise.all([
    loadAggregates(companyId, "ledger", ledgerIds, attribution),
    loadAggregates(companyId, "bank", bankIds, attribution),
  ]);

  const rowMap = new Map<string, AggregateRow[]>();
  for (const [kind, rows] of [
    ["ledger", ledgerRows],
    ["bank", bankRows],
  ] as const) {
    for (const row of rows) {
      const key = `${kind}:${row.account_id}`;
      const list = rowMap.get(key) || [];
      list.push(row);
      rowMap.set(key, list);
    }
  }
  return rowMap;
}

export async function getCashBankRevaluation(
  companyId: number,
  options: CashBankRevaluationOptions = {}
): Promise<{
  accounts: CashBankCurrencySummary[];
  currentCfaPerUsd: string | null;
  currentZmwPerUsd: string | null;
  unresolvedAccountCount: number;
}> {
  const attribution = options.attribution ?? "legacy";
  const [accounts, rates] = await Promise.all([
    loadAccounts(companyId, attribution),
    getCashBankTranslationRates(companyId, options.asOf),
  ]);
  const currentCfaPerUsd = rates.CFA;
  const currentZmwPerUsd = rates.ZMW;

  const rowMap = await loadAggregatesByAccount(accounts, companyId, attribution);

  const summaries = accounts.map((account): CashBankCurrencySummary => {
    const rows = rowMap.get(`${account.accountKind}:${account.id}`) || [];
    const native = new Map<string, Decimal>();
    let historicalBase = new Decimal(0);
    let unresolvedLegacyEntryCount = 0;
    let unresolvedLegacyNetRaw = new Decimal(0);

    for (const row of rows) {
      if (row.entry_currency === UNRESOLVED_BUCKET) {
        unresolvedLegacyEntryCount += Number.parseInt(row.unresolved_count || "0", 10) || 0;
        unresolvedLegacyNetRaw = unresolvedLegacyNetRaw.plus(row.unresolved_raw_net || 0);
        continue;
      }
      accumulateCurrency(row, native);
      historicalBase = historicalBase.plus(row.hist_base_debit).minus(row.hist_base_credit);
    }

    const openingRaw = signedOpeningBalance(account);
    const openingCurrency = normalizeStoredCurrency(account.openingBalanceCurrency);
    let openingBalanceCurrencyUnresolved = false;
    const resolveOpeningBalance = () => {
      let unresolvedOpeningBalanceRaw: string | null = null;

      if (!openingRaw.isZero()) {
        if (openingCurrency && account.openingBalanceNativeAmount != null && account.openingBalanceBaseAmount != null) {
          native.set(openingCurrency, (native.get(openingCurrency) || new Decimal(0)).plus(openingRaw));
          const openingBase = amount(account.openingBalanceBaseAmount);
          historicalBase = historicalBase.plus(account.openingBalanceSide === "Cr" ? openingBase.neg() : openingBase);
        } else {
          openingBalanceCurrencyUnresolved = true;
          unresolvedOpeningBalanceRaw = openingRaw.toDecimalPlaces(DP_AMOUNT).toFixed(DP_AMOUNT);
        }
      }
      return unresolvedOpeningBalanceRaw;
    };
    const unresolvedOpeningBalanceRaw = resolveOpeningBalance();

    const nativeBalancesByCurrency = collectNativeBalances(native);

    const unresolvedTranslationCurrencies: string[] = [];
    let translated = new Decimal(0);
    const checkCurrentRate = () => {
      let currentRateMissing = false;

      for (const [currency, value] of native) {
        if (currency === "USD") {
          translated = translated.plus(value);
        } else if (currency === "CFA" || currency === "ZMW") {
          const rate = currency === "CFA" ? currentCfaPerUsd : currentZmwPerUsd;
          if (!rate) {
            currentRateMissing = true;
            unresolvedTranslationCurrencies.push(currency);
          } else {
            translated = translated.plus(value.div(rate));
          }
        } else {
          unresolvedTranslationCurrencies.push(currency);
        }
      }
      return currentRateMissing;
    };
    const currentRateMissing = checkCurrentRate();

    const resolveOpeningCurrency = () => {
      const totalsProvisional =
        openingBalanceCurrencyUnresolved ||
        unresolvedLegacyEntryCount > 0 ||
        currentRateMissing ||
        unresolvedTranslationCurrencies.length > 0;

      const currentTranslatedBaseBalance = totalsProvisional
        ? null
        : translated.toDecimalPlaces(DP_AMOUNT).toFixed(DP_AMOUNT);
      const translationDifference = totalsProvisional
        ? null
        : translated.minus(historicalBase).toDecimalPlaces(DP_AMOUNT).toFixed(DP_AMOUNT);

      return {
        accountKind: account.accountKind,
        id: account.id,
        linkedLedgerId: account.linkedLedgerId,
        name: account.name,
        code: account.code,
        accountType: account.accountType,
        nativeBalancesByCurrency,
        historicalBaseBalance: historicalBase.toDecimalPlaces(DP_AMOUNT).toFixed(DP_AMOUNT),
        currentTranslatedBaseBalance,
        translationDifference,
        currentCfaPerUsd: currentCfaPerUsd?.toDecimalPlaces(DP_RATE).toFixed(DP_RATE) ?? null,
        currentZmwPerUsd: currentZmwPerUsd?.toDecimalPlaces(DP_RATE).toFixed(DP_RATE) ?? null,
        currentRateMissing,
        openingBalanceCurrencyUnresolved,
        unresolvedOpeningBalanceRaw,
        unresolvedLegacyEntryCount,
        unresolvedLegacyNetRaw: unresolvedLegacyNetRaw.toDecimalPlaces(DP_AMOUNT).toFixed(DP_AMOUNT),
        unresolvedTranslationCurrencies: [...new Set(unresolvedTranslationCurrencies)],
        totalsProvisional,
      };
    };
    return resolveOpeningCurrency();
  });

  return {
    accounts: summaries,
    currentCfaPerUsd: currentCfaPerUsd?.toDecimalPlaces(DP_RATE).toFixed(DP_RATE) ?? null,
    currentZmwPerUsd: currentZmwPerUsd?.toDecimalPlaces(DP_RATE).toFixed(DP_RATE) ?? null,
    unresolvedAccountCount: summaries.filter((row) => row.totalsProvisional).length,
  };
}

export async function getCashBankAccountSummary(
  companyId: number,
  accountKind: "ledger" | "bank",
  accountId: number
): Promise<CashBankCurrencySummary | null> {
  const result = await getCashBankRevaluation(companyId);
  return result.accounts.find((row) => row.accountKind === accountKind && row.id === accountId) || null;
}

function collectNativeBalances(native: Map<string, Decimal>) {
  const nativeBalancesByCurrency: NativeBalancesByCurrency = {};
  for (const [currency, value] of native) {
    if (!value.isZero()) nativeBalancesByCurrency[currency] = value.toDecimalPlaces(DP_AMOUNT).toFixed(DP_AMOUNT);
  }
  return nativeBalancesByCurrency;
}

function accumulateCurrency(row: AggregateRow, native: Map<string, Decimal>) {
  const currency = normalizeStoredCurrency(row.entry_currency) || "USD";
  native.set(
    currency,
    (native.get(currency) || new Decimal(0)).plus(amount(row.native_debit).minus(row.native_credit))
  );
}
