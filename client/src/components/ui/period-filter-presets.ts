// Extracted from ./period-filter.tsx
import { startOfDay, endOfDay, startOfWeek, startOfMonth, endOfMonth, subMonths, startOfYear, subDays } from "date-fns";
import { toIsoLocalDate } from "@/lib/format/dates";
import type { PeriodPreset } from "./PeriodFilterView";
import { shellText } from "@/i18n/catalog/shell";

type PeriodDates = { fromDate: string; toDate: string };

const monthToDate = (today: Date): PeriodDates => ({
  fromDate: toIsoLocalDate(startOfMonth(today)),
  toDate: toIsoLocalDate(today),
});

const PRESET_DATES: Partial<Record<PeriodPreset, (today: Date) => PeriodDates>> = {
  all_time: () => ({ fromDate: "", toDate: "" }),
  today: (today) => ({
    fromDate: toIsoLocalDate(startOfDay(today)),
    toDate: toIsoLocalDate(endOfDay(today)),
  }),
  yesterday: (today) => {
    const yesterday = subDays(today, 1);
    return {
      fromDate: toIsoLocalDate(startOfDay(yesterday)),
      toDate: toIsoLocalDate(endOfDay(yesterday)),
    };
  },
  this_week: (today) => ({
    fromDate: toIsoLocalDate(startOfWeek(today, { weekStartsOn: 1 })),
    toDate: toIsoLocalDate(today),
  }),
  last_7_days: (today) => ({
    fromDate: toIsoLocalDate(subDays(today, 6)),
    toDate: toIsoLocalDate(today),
  }),
  this_month: monthToDate,
  last_1_month: (today) => {
    const lastMonth = subMonths(today, 1);
    return {
      fromDate: toIsoLocalDate(startOfMonth(lastMonth)),
      toDate: toIsoLocalDate(endOfMonth(lastMonth)),
    };
  },
  last_6_months: (today) => ({
    fromDate: toIsoLocalDate(subMonths(today, 6)),
    toDate: toIsoLocalDate(today),
  }),
  this_year: (today) => ({
    fromDate: toIsoLocalDate(startOfYear(today)),
    toDate: toIsoLocalDate(today),
  }),
};

/** The yyyy-MM-dd range of a preset; "custom" (and anything unknown) starts as month to date. */
export function getPresetDates(preset: PeriodPreset): PeriodDates {
  const today = new Date();
  const dates = Object.hasOwn(PRESET_DATES, preset) ? PRESET_DATES[preset] : undefined;
  return (dates ?? monthToDate)(today);
}

const PRESET_LABELS: Partial<Record<PeriodPreset, string>> = {
  get all_time() {
    return shellText("shell.allTime");
  },
  get today() {
    return shellText("shell.today");
  },
  get yesterday() {
    return shellText("shell.yesterday");
  },
  get this_week() {
    return shellText("shell.thisWeek");
  },
  get last_7_days() {
    return shellText("shell.last7Days");
  },
  get this_month() {
    return shellText("shell.thisMonth");
  },
  get this_year() {
    return shellText("shell.thisYear");
  },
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
  if (preset === "custom") return shellText("shell.customRange");
  return shellText("shell.selectPeriod");
}
