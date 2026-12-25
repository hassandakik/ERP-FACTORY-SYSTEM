import { useMemo } from "react";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { useOptionalDateFormat } from "@/contexts/DateFormatContext";
import {
  formatDate,
  formatDatePattern,
  formatDateTime,
  formatShortDate,
  formatTime,
  type DateFormatOptions,
} from "./dates";
import { getFormatSettings, type FormatSettings } from "./formatSettings";
import { formatMoney, type MoneyFormatOptions } from "./money";
import { formatCount, formatNumber, formatPercent, type NumberFormatOptions } from "./numbers";

type DateInput = Parameters<typeof formatDate>[0];
type NumericInput = Parameters<typeof formatNumber>[0];

/**
 * Formatters bound to the signed-in user's language and date-format setting.
 * Components that use it re-render when either changes.
 */
export function useFormatters() {
  const language = useApplicationLanguageCode();
  const dateFormat = useOptionalDateFormat()?.dateFormat ?? getFormatSettings().dateFormat;
  return useMemo(() => {
    const settings: FormatSettings = { language, dateFormat };
    return {
      ...settings,
      formatNumber: (value: NumericInput, options: NumberFormatOptions = {}) =>
        formatNumber(value, { ...settings, ...options }),
      formatCount: (value: NumericInput) => formatCount(value, settings),
      formatPercent: (value: NumericInput, options: NumberFormatOptions = {}) =>
        formatPercent(value, { ...settings, ...options }),
      formatMoney: (value: NumericInput, options: MoneyFormatOptions) =>
        formatMoney(value, { ...settings, ...options }),
      formatDate: (value: DateInput, options: DateFormatOptions = {}) => formatDate(value, { ...settings, ...options }),
      /** The user's date format, with a dash for a blank or unreadable date. */
      formatDateOrDash: (value: Exclude<DateInput, number>) => formatDate(value, { ...settings, placeholder: "—" }),
      formatShortDate: (value: DateInput, options: DateFormatOptions = {}) =>
        formatShortDate(value, { ...settings, ...options }),
      formatTime: (value: DateInput, options: DateFormatOptions = {}) => formatTime(value, { ...settings, ...options }),
      formatDateTime: (value: DateInput, options: DateFormatOptions = {}) =>
        formatDateTime(value, { ...settings, ...options }),
      formatDatePattern: (value: DateInput, pattern: string, options: DateFormatOptions = {}) =>
        formatDatePattern(value, pattern, { ...settings, ...options }),
    };
  }, [language, dateFormat]);
}
