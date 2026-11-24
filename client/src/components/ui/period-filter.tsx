import { useState } from "react";
import { CalendarIcon, ChevronDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { getPresetDates, periodFilterLabel } from "./period-filter-presets";

export type PeriodPreset =
  | "all_time"
  | "today"
  | "yesterday"
  | "this_week"
  | "this_month"
  | "last_1_month"
  | "last_6_months"
  | "this_year"
  | "custom";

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

export function getDefaultPeriodValue(preset: PeriodPreset = "this_month"): PeriodFilterValue {
  const dates = getPresetDates(preset);
  return { ...dates, preset };
}

function PeriodPresetMenu({
  displayLabel,
  testId,
  isMobile,
  hideCustomInputs,
  requireBoundedRange,
  onPreset,
}: {
  displayLabel: string;
  testId: string | undefined;
  isMobile: boolean;
  hideCustomInputs: boolean;
  requireBoundedRange: boolean;
  onPreset: (preset: PeriodPreset) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="w-full min-w-0 justify-between gap-1 sm:w-auto"
          data-testid={testId || "period-filter-dropdown"}
        >
          <CalendarIcon className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left sm:max-w-[200px]">{displayLabel}</span>
          <ChevronDown className="h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={isMobile ? "start" : "end"} className="w-56 max-w-[calc(100vw-1rem)]">
        {!requireBoundedRange && (
          <>
            <DropdownMenuItem onClick={() => onPreset("all_time")} data-testid="period-preset-all-time">
              All Time
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onClick={() => onPreset("today")} data-testid="period-preset-today">
          Today
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPreset("yesterday")} data-testid="period-preset-yesterday">
          Yesterday
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPreset("this_week")} data-testid="period-preset-this-week">
          This Week
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPreset("this_month")} data-testid="period-preset-this-month">
          This Month
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPreset("last_1_month")} data-testid="period-preset-last-1-month">
          Last 1 Month
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPreset("last_6_months")} data-testid="period-preset-last-6-months">
          Last 6 Months
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPreset("this_year")} data-testid="period-preset-this-year">
          This Year
        </DropdownMenuItem>
        {!hideCustomInputs && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onPreset("custom")} data-testid="period-preset-custom">
              Custom Range...
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PeriodCustomRangeDialog({
  open,
  onOpenChange,
  selected,
  onDayClick,
  isMobile,
  defaultMonth,
  awaitingEndDate,
  requireBoundedRange,
  onOpenRange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: DateRange | undefined;
  onDayClick: (day: Date) => void;
  isMobile: boolean;
  defaultMonth: Date;
  awaitingEndDate: boolean;
  requireBoundedRange: boolean;
  onOpenRange: (side: "from" | "to") => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-fit p-0" data-testid="period-custom-range-dialog">
        <DialogHeader className="px-4 pb-0 pt-4">
          <DialogTitle className="flex items-center justify-between text-sm font-medium">Select date range</DialogTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">Click a start date, then an end date</p>
        </DialogHeader>
        <DialogBody className="px-2 sm:px-3">
          <Calendar
            mode="range"
            selected={selected}
            onDayClick={onDayClick}
            numberOfMonths={isMobile ? 1 : 2}
            defaultMonth={defaultMonth}
          />
        </DialogBody>
        {awaitingEndDate && (
          <div className="space-y-2 px-4 text-center text-xs text-muted-foreground">
            <div>Now click an end date</div>
            {!requireBoundedRange && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenRange("from")}
                  data-testid="period-open-range-from"
                >
                  Start date only
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenRange("to")}
                  data-testid="period-open-range-to"
                >
                  End date only
                </Button>
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end px-4 pb-4">
          <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
            <X className="mr-1 h-3.5 w-3.5" /> Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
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
  "data-testid": testId,
}: PeriodFilterProps) {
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

  const displayLabel = periodFilterLabel(value.preset, fromDateObj, toDateObj, formatDisplayDate);

  return (
    <div className={cn("flex min-w-0 w-full flex-wrap items-center gap-2 sm:w-auto", className)}>
      <PeriodPresetMenu
        displayLabel={displayLabel}
        testId={testId}
        isMobile={isMobile}
        hideCustomInputs={hideCustomInputs}
        requireBoundedRange={requireBoundedRange}
        onPreset={handlePresetChange}
      />

      {/* Calendar in a modal Dialog — immune to DismissableLayer race conditions */}
      {!hideCustomInputs && (
        <PeriodCustomRangeDialog
          open={calendarOpen}
          onOpenChange={setCalendarOpen}
          selected={draftFromDate ? { from: draftFromDate, to: undefined } : calendarRange}
          onDayClick={handleDayClick}
          isMobile={isMobile}
          defaultMonth={fromDateObj ?? toDateObj ?? new Date()}
          awaitingEndDate={Boolean(draftFromDate)}
          requireBoundedRange={requireBoundedRange}
          onOpenRange={applyOpenRange}
        />
      )}
    </div>
  );
}
