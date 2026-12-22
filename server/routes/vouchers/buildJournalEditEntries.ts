// Extracted from ./voucherJournalRoutes.ts
import { normalizeVoucherEntryAmounts } from "../../services/accounting/currencyAmounts";
import {
  isVoucherAccountType,
  voucherEntryAccountLink,
} from "../../services/accounting/voucher/voucherEntryAccountLink";

export function buildJournalEditEntries(
  entries: readonly {
    amount: string;
    narration?: string | null;
    accountType: string;
    accountId: number;
    type: string;
  }[],
  vCurrencyPatch: string,
  vRateRawPatch: string | number | null,
  voucherId: number
) {
  const voucherEntriesToCreate = [];

  // Create new entries with dual-currency normalization.
  for (const entry of entries) {
    const amount: string = entry.amount;
    const narration = entry.narration || null;

    // Determine account field
    const accountField = isVoucherAccountType(entry.accountType)
      ? voucherEntryAccountLink(entry.accountType, entry.accountId)
      : {};

    const norm = normalizeVoucherEntryAmounts({
      transactionCurrency: vCurrencyPatch,
      baseCurrency: "USD",
      transactionDebitAmount: entry.type === "DR" ? amount : "0",
      transactionCreditAmount: entry.type === "CR" ? amount : "0",
      historicalRate: vRateRawPatch,
    });

    voucherEntriesToCreate.push({
      voucherId: voucherId,
      ...accountField,
      debitAmount: norm.debitAmount,
      creditAmount: norm.creditAmount,
      transactionCurrency: norm.transactionCurrency,
      transactionDebitAmount: norm.transactionDebitAmount,
      transactionCreditAmount: norm.transactionCreditAmount,
      baseDebitAmount: norm.baseDebitAmount,
      baseCreditAmount: norm.baseCreditAmount,
      historicalExchangeRate: norm.historicalExchangeRate,
      rateConvention: norm.rateConvention,
      narration,
    });
  }
  return voucherEntriesToCreate;
}
