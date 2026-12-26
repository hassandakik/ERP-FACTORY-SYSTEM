import { parseDateValue } from "./dates";
import { getFormatSettings, interfaceLocale } from "./formatSettings";

const NAMED_DATES = {
  day: { month: "short", day: "numeric" },
  dayYear: { month: "short", day: "numeric", year: "numeric" },
  full: { weekday: "long", month: "long", day: "numeric", year: "numeric" },
  month: { month: "long" },
  monthYear: { month: "long", year: "numeric" },
  weekday: { weekday: "long" },
  weekdayShort: { weekday: "short" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

/** A date with its month or weekday name, in the order and words of the user's language: "Dec 26", "26 déc.". */
export function formatNamedDate(value: Date | string | number, style: keyof typeof NAMED_DATES): string {
  return parseDateValue(value)?.toLocaleDateString(interfaceLocale(), NAMED_DATES[style]) ?? "";
}

/** How long ago, in the user's language: "5m ago", "il y a 5 min". */
export function formatTimeAgo(seconds: number): string {
  const style = getFormatSettings().language === "en" ? "narrow" : "short";
  const ago = (amount: number, unit: Intl.RelativeTimeFormatUnit) =>
    new Intl.RelativeTimeFormat(interfaceLocale(), { style }).format(-Math.floor(amount), unit);
  if (seconds < 60) return ago(seconds, "second");
  if (seconds < 3600) return ago(seconds / 60, "minute");
  if (seconds < 86_400) return ago(seconds / 3600, "hour");
  return ago(seconds / 86_400, "day");
}
