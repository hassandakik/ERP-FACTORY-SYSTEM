import { useState } from "react";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useIsMobile } from "@/hooks/use-mobile";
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
import type { DateRange } from "react-day-picker";
import { PeriodFilterSection1, type PeriodPreset } from "./PeriodFilterSection1";
export type { PeriodPreset } from "./PeriodFilterSection1";

export interface PeriodFilterValue {
  fromDate: string;
  toDate: string;
  preset: PeriodPreset;
}

interface PeriodFilterProps {
  value: PeriodFilterValue;
  onChange: (value: PeriodFilterValue) => void;
  defaultPreset?: PeriodPreset;
  className?: string;
  hideCustomInputs?: boolean;
  /** For reports that need both dates: hides "All Time" and the open-range (one-date) choices. */
  requireBoundedRange?: boolean;
  "data-testid"?: string;
}

/**
 * Parse the YYYY-MM-DD strings used by report filters without ever returning
 * an Invalid Date. Persisted browser state can outlive schema/UI changes, so a
 * string being present is not enough to trust it as a calendar value.
 */
export function parsePeriodFilterDate(dateValue: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return undefined;

  const [year, month, day] = dateValue.split("-").map(Number);
  const parsed = new Date(year, month - 1, day, 12, 0, 0, 0);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return undefined;
  }

  return parsed;
}

function getPresetDates(preset: PeriodPreset): { fromDate: string; toDate: string } {
  const today = new Date();
  const formatDate = (d: Date) => format(d, "yyyy-MM-dd");

  switch (preset) {
    case "all_time":
      return { fromDate: "", toDate: "" };
    case "today":
      return {
        fromDate: formatDate(startOfDay(today)),
        toDate: formatDate(endOfDay(today)),
      };
    case "yesterday": {
      const yesterday = subDays(today, 1);
      return {
        fromDate: formatDate(startOfDay(yesterday)),
        toDate: formatDate(endOfDay(yesterday)),
      };
    }
    case "this_week":
      return {
        fromDate: formatDate(startOfWeek(today, { weekStartsOn: 1 })),
        toDate: formatDate(today),
      };
    case "this_month":
      return {
        fromDate: formatDate(startOfMonth(today)),
        toDate: formatDate(today),
      };
    case "last_1_month": {
      const lastMonth = subMonths(today, 1);
      return {
        fromDate: formatDate(startOfMonth(lastMonth)),
        toDate: formatDate(endOfMonth(lastMonth)),
      };
    }
    case "last_6_months": {
      return {
        fromDate: formatDate(subMonths(today, 6)),
        toDate: formatDate(today),
      };
    }
    case "this_year":
      return {
        fromDate: formatDate(startOfYear(today)),
        toDate: formatDate(today),
      };
    case "custom":
    default:
      return {
        fromDate: formatDate(startOfMonth(today)),
        toDate: formatDate(today),
      };
  }
}

export function getDefaultPeriodValue(preset: PeriodPreset = "this_month"): PeriodFilterValue {
  const dates = getPresetDates(preset);
  return { ...dates, preset };
}

export function PeriodFilter({
  value,
  onChange,
  className,
  hideCustomInputs = false,
  requireBoundedRange = false,
  "data-testid": testId,
}: PeriodFilterProps) {
  const { formatDisplayDate } = useDateFormat();
  const isMobile = useIsMobile();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [draftFromDate, setDraftFromDate] = useState<Date | undefined>(undefined);

  // Never pass an Invalid Date into react-day-picker/date-fns. Old session
  // storage or manually edited state may contain malformed/impossible dates,
  // and date-fns throws RangeError("Invalid time value") when formatting them.
  const fromDateObj = parsePeriodFilterDate(value.fromDate);
  const toDateObj = parsePeriodFilterDate(value.toDate);

  const calendarRange: DateRange | undefined =
    fromDateObj || toDateObj ? { from: fromDateObj, to: toDateObj } : undefined;

  const handlePresetChange = (preset: PeriodPreset) => {
    if (preset === "custom") {
      // Always start a fresh two-click selection, even when an old range exists.
      setDraftFromDate(undefined);
      // Open after the DropdownMenu has closed to avoid DismissableLayer races.
      setTimeout(() => setCalendarOpen(true), 0);
    } else {
      const dates = getPresetDates(preset);
      onChange({ ...dates, preset });
    }
  };

  const handleDayClick = (day: Date) => {
    if (!draftFromDate) {
      // First click selects From only; never close the dialog here.
      setDraftFromDate(day);
      return;
    }

    // Second click completes the new range, regardless of the previous filter.
    const [from, to] = day < draftFromDate ? [day, draftFromDate] : [draftFromDate, day];
    onChange({
      fromDate: format(from, "yyyy-MM-dd"),
      toDate: format(to, "yyyy-MM-dd"),
      preset: "custom",
    });
    setDraftFromDate(undefined);
    setCalendarOpen(false);
  };

  const applyOpenRange = (side: "from" | "to") => {
    if (!draftFromDate) return;
    const day = format(draftFromDate, "yyyy-MM-dd");
    onChange({ fromDate: side === "from" ? day : "", toDate: side === "to" ? day : "", preset: "custom" });
    setDraftFromDate(undefined);
    setCalendarOpen(false);
  };

  function buildLabel(): string {
    if (value.preset === "all_time") return "All Time";
    if (value.preset === "today") return "Today";
    if (value.preset === "yesterday") return "Yesterday";
    if (value.preset === "this_week") return "This Week";
    if (value.preset === "this_month") return "This Month";
    if (value.preset === "this_year") return "This Year";
    if (fromDateObj && toDateObj) {
      const from = formatDisplayDate(fromDateObj);
      const to = formatDisplayDate(toDateObj);
      if (from === to) return from;
      return `${from} – ${to}`;
    }
    // Open ranges: "from a date onward" or "up to a date".
    if (fromDateObj) return `${formatDisplayDate(fromDateObj)} –`;
    if (toDateObj) return `– ${formatDisplayDate(toDateObj)}`;
    if (value.preset === "custom") return "Custom Range";
    return "Select period";
  }

  const displayLabel = buildLabel();

  return (
    <PeriodFilterSection1
      className={className}
      testId={testId}
      displayLabel={displayLabel}
      isMobile={isMobile}
      requireBoundedRange={requireBoundedRange}
      handlePresetChange={handlePresetChange}
      hideCustomInputs={hideCustomInputs}
      calendarOpen={calendarOpen}
      setCalendarOpen={setCalendarOpen}
      draftFromDate={draftFromDate}
      calendarRange={calendarRange}
      handleDayClick={handleDayClick}
      fromDateObj={fromDateObj}
      toDateObj={toDateObj}
      applyOpenRange={applyOpenRange}
    />
  );
}
