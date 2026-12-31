/**
 * The one place that turns numbers, amounts and dates into display text.
 *
 * Every function follows the signed-in user's language (separators, month
 * names; digits stay Latin) and date-format setting (MM/DD/YYYY or DD/MM/YYYY).
 * In components prefer `useFormatters()`, which re-renders on a change; the
 * plain functions read the same settings (kept current by the language and
 * date-format providers) and accept `{ language, dateFormat }` to override them.
 *
 * scripts/audit-local-formatters.mjs keeps new Intl.NumberFormat /
 * toLocaleString / date-fns format calls out of other client files.
 */
export {
  getFormatSettings,
  numberLocale,
  resetFormatSettings,
  setFormatSettings,
  type DateFormatPreference,
  type FormatSettings,
  type FormatSettingsOverride,
} from "./formatSettings";
export {
  formatCount,
  formatFixed,
  formatKg,
  formatNumber,
  formatPercent,
  formatQuantity,
  formatOrDash,
  formatTrimmed,
  formatStockBalance,
  type NumberFormatOptions,
} from "./numbers";
export { formatMoneyDisplay, formatNativeMoney, formatUsd, formatUsdOrZero, formatUsdTrimmed } from "../moneyDisplay";
export { formatMoney, type MoneyFormatOptions } from "./money";
export {
  dateFnsLocale,
  formatDate,
  formatDatePattern,
  formatDateTime,
  formatDayMonth,
  formatDayMonthTime,
  formatScanClock,
  formatShortDate,
  formatTime,
  formatTrackingDay,
  formatWeekdayDate,
  formatZonedClock,
  parseDateValue,
  toIsoLocalDate,
  type DateFormatOptions,
} from "./dates";
export { useFormatters } from "./useFormatters";
