import Decimal from "decimal.js";
import { type CashBankTranslationRates } from "./cash-bank-translation-rates/cashBankTranslationRates";

export function summarizeTranslation(
  native: Map<string, Decimal>,
  rates: CashBankTranslationRates,
  openingBalanceCurrencyUnresolved: boolean,
  unresolvedLegacyEntryCount: number
) {
  const unresolvedTranslationCurrencies: string[] = [];
  let translated = new Decimal(0);
  let currentRateMissing = false;

  for (const [currency, value] of native) {
    if (currency === "USD") {
      translated = translated.plus(value);
    } else if (currency === "CFA" || currency === "ZMW") {
      const rate = rates[currency];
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

  const totalsProvisional =
    openingBalanceCurrencyUnresolved ||
    unresolvedLegacyEntryCount > 0 ||
    currentRateMissing ||
    unresolvedTranslationCurrencies.length > 0;
  return { unresolvedTranslationCurrencies, translated, currentRateMissing, totalsProvisional };
}
