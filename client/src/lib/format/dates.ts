import { format as formatWithPattern, parseISO, type Locale } from "date-fns";
import { ar, fr } from "date-fns/locale";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import {
  numberLocale,
  resolveFormatSettings,
  type DateFormatPreference,
  type FormatSettingsOverride,
} from "./formatSettings";
import { shellText } from "@/i18n/catalog/shell";

type DateInput = Date | string | number | null | undefined;

const DATE_FNS_LOCALES: Partial<Record<ApplicationLanguage, Locale>> = { fr, ar };

/** date-fns locale for month and day names; undefined keeps date-fns' English. */
export function dateFnsLocale(language: ApplicationLanguage): Locale | undefined {
  return DATE_FNS_LOCALES[language];
}

/** "2026-12-09" is a calendar day, not UTC midnight; other strings parse as ISO or Date text. */
export function parseDateValue(value: DateInput): Date | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") return Number.isFinite(value) ? new Date(value) : null;
  let parsed: Date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    parsed = new Date(year, month - 1, day);
  } else if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    parsed = parseISO(value);
  } else {
    parsed = new Date(value);
  }
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const FULL_PATTERNS: Record<DateFormatPreference, string> = { "DD/MM/YYYY": "dd/MM/yyyy", "MM/DD/YYYY": "MM/dd/yyyy" };
const SHORT_PATTERNS: Record<DateFormatPreference, string> = { "DD/MM/YYYY": "d/MMM/yy", "MM/DD/YYYY": "MMM d, yy" };
const COMPACT_PATTERNS: Record<DateFormatPreference, string> = { "DD/MM/YYYY": "dd/MM/yy", "MM/DD/YYYY": "MM/dd/yy" };
const DAY_MONTH_PATTERNS: Record<DateFormatPreference, string> = { "DD/MM/YYYY": "d MMM", "MM/DD/YYYY": "MMM d" };
/** The Intl locale that writes digits in the order of the user's date format, for dates in another time zone. */
const ORDER_LOCALES: Record<DateFormatPreference, string> = { "DD/MM/YYYY": "en-GB", "MM/DD/YYYY": "en-US" };

export interface DateFormatOptions extends FormatSettingsOverride {
  /** Text for a blank or invalid value (default: the value itself as text, "" when blank). */
  placeholder?: string;
}

function fallback(value: DateInput, options: DateFormatOptions): string {
  if (options.placeholder !== undefined) return options.placeholder;
  return value == null ? "" : String(value);
}

/** Any date-fns pattern with month and day names in the user's language: `formatDatePattern(d, "dd MMM yyyy")`. */
export function formatDatePattern(value: DateInput, pattern: string, options: DateFormatOptions = {}): string {
  const date = parseDateValue(value);
  if (!date) return fallback(value, options);
  const { language } = resolveFormatSettings(options);
  return formatWithPattern(date, pattern, { locale: dateFnsLocale(language) });
}

/** Short month name in the user's language for a month number 1-12: "Sep"; blank otherwise. */
export function monthShortName(month: number): string {
  return month >= 1 && month <= 12 ? formatDatePattern(new Date(2000, month - 1, 1), "MMM") : "";
}

/** Weekday name in the user's language, 0 = Sunday. */
export function weekdayName(day: number, style: "long" | "short" = "long"): string {
  // 2 January 2000 was a Sunday.
  return formatDatePattern(new Date(2000, 0, 2 + day), style === "long" ? "EEEE" : "EEE");
}

/** The user's chosen date format: 12/09/2026 (MM/DD/YYYY) or 09/12/2026 (DD/MM/YYYY). */
export function formatDate(value: DateInput, options: DateFormatOptions = {}): string {
  return formatDatePattern(value, FULL_PATTERNS[resolveFormatSettings(options).dateFormat], options);
}

/** Compact form of the user's date format: "Dec 9, 26" or "9/Dec/26". */
export function formatShortDate(value: DateInput, options: DateFormatOptions = {}): string {
  return formatDatePattern(value, SHORT_PATTERNS[resolveFormatSettings(options).dateFormat], options);
}

/** Hours and minutes in the user's language: "02:05 PM" (en), "14:05" (fr). Blank when invalid. */
export function formatTime(value: DateInput, options: DateFormatOptions = {}): string {
  const date = parseDateValue(value);
  if (!date) return options.placeholder ?? "";
  const { language } = resolveFormatSettings(options);
  return new Intl.DateTimeFormat(numberLocale(language), { hour: "2-digit", minute: "2-digit" }).format(date);
}

/** The user's date format followed by the time: "12/09/2026, 14:05". */
export function formatDateTime(value: DateInput, options: DateFormatOptions = {}): string {
  const date = parseDateValue(value);
  if (!date) return fallback(value, options);
  return `${formatDate(date, options)}, ${formatTime(date, options)}`;
}

/** A day without its year, for labels with little room: "Dec 9" (MM/DD/YYYY) or "9 Dec" (DD/MM/YYYY). */
export function formatDayMonth(value: DateInput, options: DateFormatOptions = {}): string {
  return formatDatePattern(value, DAY_MONTH_PATTERNS[resolveFormatSettings(options).dateFormat], options);
}

/** A recent moment without its year: "Dec 9, 02:05 PM" or "9 Dec, 02:05 PM". */
export function formatDayMonthTime(value: DateInput, options: DateFormatOptions = {}): string {
  const date = parseDateValue(value);
  if (!date) return fallback(value, options);
  return `${formatDayMonth(date, options)}, ${formatTime(date, options)}`;
}

/** The weekday before the user's date format: "Wed, 12/09/2026". */
export function formatWeekdayDate(value: DateInput, style: "long" | "short" = "short"): string {
  const date = parseDateValue(value);
  if (!date) return fallback(value, {});
  return `${weekdayName(date.getDay(), style)}, ${formatDate(date)}`;
}

/**
 * A stored day with a two-digit year, for narrow tracking tables, in the order of the user's
 * date format: 12/09/26 or 09/12/26. A timestamp shows the day it was stored with.
 */
export function formatTrackingDay(value: string | null | undefined, placeholder = "—"): string {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(value ?? "")?.[0];
  return formatDatePattern(day, COMPACT_PATTERNS[resolveFormatSettings().dateFormat], { placeholder });
}

/**
 * The local calendar day as YYYY-MM-DD, for API parameters and file names (not
 * for display). Same text as `date.toLocaleDateString("en-CA")`, including
 * "Invalid Date" for an invalid date.
 */
export function toIsoLocalDate(date: Date): string {
  if (Number.isNaN(date.getTime())) return shellText("shell.invalidDate");
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Day, month and 24-hour time as read on a clock in `timeZone`: "12/09, 14:05" or "09/12, 14:05" in the
 * viewer's date format. For records that belong to a place (an attendance terminal), whatever the
 * viewer's own timezone or language.
 */
export function formatZonedClock(value: DateInput, timeZone: string, placeholder = "—"): string {
  const date = parseDateValue(value);
  if (!date) return placeholder;
  return new Intl.DateTimeFormat(ORDER_LOCALES[resolveFormatSettings().dateFormat], {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** Factory scan evidence uses the recording site's clock, including seconds. */
export function formatScanClock(date: Date, timeZone: string, includeDate = false): string {
  return new Intl.DateTimeFormat(ORDER_LOCALES[resolveFormatSettings().dateFormat], {
    ...(includeDate ? { day: "2-digit" as const, month: "2-digit" as const, year: "numeric" as const } : {}),
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}
