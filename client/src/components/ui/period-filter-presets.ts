// Extracted from ./period-filter.tsx
import {
  format,
  startOfDay,
  endOfDay,
  startOfWeek,
  startOfMonth,
  endOfMonth,
  subMonths,
  startOfYear,
  subDays,
} from "date-fns";
import type { PeriodPreset } from "./PeriodFilterView";

type PeriodDates = { fromDate: string; toDate: string };

const formatDate = (d: Date) => format(d, "yyyy-MM-dd");

const monthToDate = (today: Date): PeriodDates => ({
  fromDate: formatDate(startOfMonth(today)),
  toDate: formatDate(today),
});

const PRESET_DATES: Partial<Record<PeriodPreset, (today: Date) => PeriodDates>> = {
  all_time: () => ({ fromDate: "", toDate: "" }),
  today: (today) => ({
    fromDate: formatDate(startOfDay(today)),
    toDate: formatDate(endOfDay(today)),
  }),
  yesterday: (today) => {
    const yesterday = subDays(today, 1);
    return {
      fromDate: formatDate(startOfDay(yesterday)),
      toDate: formatDate(endOfDay(yesterday)),
    };
  },
  this_week: (today) => ({
    fromDate: formatDate(startOfWeek(today, { weekStartsOn: 1 })),
    toDate: formatDate(today),
  }),
  last_7_days: (today) => ({
    fromDate: formatDate(subDays(today, 6)),
    toDate: formatDate(today),
  }),
  this_month: monthToDate,
  last_1_month: (today) => {
    const lastMonth = subMonths(today, 1);
    return {
      fromDate: formatDate(startOfMonth(lastMonth)),
      toDate: formatDate(endOfMonth(lastMonth)),
    };
  },
  last_6_months: (today) => ({
    fromDate: formatDate(subMonths(today, 6)),
    toDate: formatDate(today),
  }),
  this_year: (today) => ({
    fromDate: formatDate(startOfYear(today)),
    toDate: formatDate(today),
  }),
};

/** The yyyy-MM-dd range of a preset; "custom" (and anything unknown) starts as month to date. */
export function getPresetDates(preset: PeriodPreset): PeriodDates {
  const today = new Date();
  const dates = Object.hasOwn(PRESET_DATES, preset) ? PRESET_DATES[preset] : undefined;
  return (dates ?? monthToDate)(today);
}

const PRESET_LABELS: Partial<Record<PeriodPreset, string>> = {
  all_time: "All Time",
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This Week",
  last_7_days: "Last 7 Days",
  this_month: "This Month",
  this_year: "This Year",
};

/** The trigger label: a named preset, else the selected (possibly open) range. */
export function periodFilterLabel(
  preset: PeriodPreset,
  fromDateObj: Date | undefined,
  toDateObj: Date | undefined,
  formatDisplayDate: (date: Date) => string
): string {
  const presetLabel = Object.hasOwn(PRESET_LABELS, preset) ? PRESET_LABELS[preset] : undefined;
  if (presetLabel) return presetLabel;
  if (fromDateObj && toDateObj) {
    const from = formatDisplayDate(fromDateObj);
    const to = formatDisplayDate(toDateObj);
    if (from === to) return from;
    return `${from} – ${to}`;
  }
  // Open ranges: "from a date onward" or "up to a date".
  if (fromDateObj) return `${formatDisplayDate(fromDateObj)} –`;
  if (toDateObj) return `– ${formatDisplayDate(toDateObj)}`;
  if (preset === "custom") return "Custom Range";
  return "Select period";
}
