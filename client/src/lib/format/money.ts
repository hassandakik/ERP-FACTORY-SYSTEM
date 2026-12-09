import { formatMoneyDisplay, type MoneyDisplayOptions } from "@/lib/moneyDisplay";
import { numberLocale, resolveFormatSettings, type FormatSettingsOverride } from "./formatSettings";

type NumericInput = number | string | null | undefined;

export interface MoneyFormatOptions extends FormatSettingsOverride, Omit<MoneyDisplayOptions, "locale"> {}

/**
 * An amount in its own currency with that currency's prefix ($, K, CFA ...),
 * separators in the user's language. No conversion happens here.
 */
export function formatMoney(value: NumericInput, options: MoneyFormatOptions): string {
  const { language } = resolveFormatSettings(options);
  return formatMoneyDisplay(value, { ...options, locale: numberLocale(language) });
}
