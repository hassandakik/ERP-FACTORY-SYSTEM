import { useState } from "react";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { PeriodFilterView, type PeriodPreset, type PeriodShortcut } from "./PeriodFilterView";
import { getPresetDates, periodFilterLabel } from "./period-filter-presets";
export type { PeriodPreset } from "./PeriodFilterView";

import type { PeriodFilterValue } from "@/lib/period-filter-types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellText, shellCatalog } from "@/i18n/catalog/shell";
export type { PeriodFilterValue } from "@/lib/period-filter-types";

interface PeriodFilterProps {
  value: PeriodFilterValue;
  onChange: (value: PeriodFilterValue) => void;
  defaultPreset?: PeriodPreset;
  className?: string;
  hideCustomInputs?: boolean;
  /** For reports that need both dates: hides "All Time" and the open-range (one-date) choices. */
  requireBoundedRange?: boolean;
  /** The available date shortcuts. All Time and Custom Range are controlled separately. */
  shortcuts?: readonly PeriodShortcut[];
  /** Display text for the empty-range choice when the report uses API defaults. */
  allTimeLabel?: string;
  /** Last date that may be selected in the custom calendar. */
  maxDate?: Date;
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

export function getDefaultPeriodValue(preset: PeriodPreset = "this_month"): PeriodFilterValue {
  const dates = getPresetDates(preset);
  return { ...dates, preset };
}

/** The custom-range dialog: open state, the two-click draft and the preset/open-range shortcuts. */
function usePeriodRangeSelection(onChange: (value: PeriodFilterValue) => void) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [draftFromDate, setDraftFromDate] = useState<Date | undefined>(undefined);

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

  return { calendarOpen, setCalendarOpen, draftFromDate, handlePresetChange, handleDayClick, applyOpenRange };
}

export function PeriodFilter({
  value,
  onChange,
  className,
  hideCustomInputs = false,
  requireBoundedRange = false,
  shortcuts,
  allTimeLabel = shellText("shell.allTime"),
  maxDate,
  "data-testid": testId,
}: PeriodFilterProps) {
  // Subscribes so the default texts above follow the language.
  useModuleTranslation(shellCatalog);
  const { formatDisplayDate } = useDateFormat();
  const isMobile = useIsMobile();
  const { calendarOpen, setCalendarOpen, draftFromDate, handlePresetChange, handleDayClick, applyOpenRange } =
    usePeriodRangeSelection(onChange);

  // Never pass an Invalid Date into react-day-picker/date-fns. Old session
  // storage or manually edited state may contain malformed/impossible dates,
  // and date-fns throws RangeError("Invalid time value") when formatting them.
  const fromDateObj = parsePeriodFilterDate(value.fromDate);
  const toDateObj = parsePeriodFilterDate(value.toDate);

  const calendarRange: DateRange | undefined =
    fromDateObj || toDateObj ? { from: fromDateObj, to: toDateObj } : undefined;

  const displayLabel =
    value.preset === "all_time"
      ? allTimeLabel
      : periodFilterLabel(value.preset, fromDateObj, toDateObj, formatDisplayDate);

  return (
    <PeriodFilterView
      className={className}
      testId={testId}
      displayLabel={displayLabel}
      isMobile={isMobile}
      requireBoundedRange={requireBoundedRange}
      shortcuts={shortcuts}
      allTimeLabel={allTimeLabel}
      maxDate={maxDate}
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
