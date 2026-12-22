import { jumpDateRange, stepDateRange, type DateDirection } from "./date-navigation";

/** The native input's actual storage format, never a coerced posting date. */
export type BrowseDateUnit = "day" | "month" | "year";
const length = { day: 10, month: 7, year: 4 } as const;

function anchor(value: string, unit: BrowseDateUnit): string {
  if (value.length !== length[unit]) return "";
  return unit === "day" ? value : unit === "month" ? value + "-01" : value + "-01-01";
}

function bounded(value: string, min?: string, max?: string): string | undefined {
  return (!min || value >= min) && (!max || value <= max) ? value : undefined;
}

export function stepBrowseValue(
  value: string,
  direction: DateDirection,
  unit: BrowseDateUnit,
  min?: string,
  max?: string
): string | undefined {
  const date = anchor(value, unit);
  if (!date) return undefined;
  const result = stepDateRange({ fromDate: date, toDate: date, preset: "custom" }, direction, unit);
  return result ? bounded(result.fromDate.slice(0, length[unit]), min, max) : undefined;
}

export function jumpBrowseValue(date: string, unit: BrowseDateUnit, min?: string, max?: string): string | undefined {
  const result = jumpDateRange({ fromDate: "", toDate: "", preset: "all_time" }, date);
  return result ? bounded(result.fromDate.slice(0, length[unit]), min, max) : undefined;
}

export function calendarMonthRange(month: string): { from: string; to: string } | undefined {
  const start = anchor(month, "month");
  if (!start || jumpBrowseValue(start, "month") !== month) return undefined;
  const end = new Date(start + "T00:00:00Z");
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return { from: start, to: end.toISOString().slice(0, 10) };
}

/** Multi-month matrices shift every selected month together; all-time cannot step. */
export function stepMonthSet(months: readonly string[], direction: DateDirection): string[] | undefined {
  if (!months.length) return undefined;
  const shifted = months.map((month) => stepBrowseValue(month, direction, "month"));
  return shifted.every((month): month is string => !!month) ? shifted : undefined;
}

/** F2 selects one month from All Time, or moves the selected set as a whole. */
export function jumpMonthSet(months: readonly string[], date: string): string[] | undefined {
  const target = jumpBrowseValue(date, "month");
  if (!target) return undefined;
  if (!months.length) return [target];
  const sorted = [...months].sort();
  if (sorted.some((month) => jumpBrowseValue(month + "-01", "month") !== month)) return undefined;
  const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
  const delta = monthIndex(target) - monthIndex(sorted[0]);
  const shifted = months.map((month) => {
    const index = monthIndex(month) + delta;
    const year = Math.floor(index / 12);
    if (year < 1 || year > 9999) return undefined;
    return String(year).padStart(4, "0") + "-" + String((index % 12) + 1).padStart(2, "0");
  });
  return shifted.every((month): month is string => !!month) ? shifted : undefined;
}
