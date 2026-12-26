import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./period-filter.tsx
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
import { cn } from "@/lib/utils";
import type { DateRange } from "react-day-picker";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

import type { PeriodPreset, PeriodShortcut } from "@/lib/period-filter-types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { panelsText } from "@/i18n/catalog/panels";
export type { PeriodPreset, PeriodShortcut } from "@/lib/period-filter-types";

const DEFAULT_SHORTCUTS = [
  "today",
  "yesterday",
  "this_week",
  "this_month",
  "last_1_month",
  "last_6_months",
  "this_year",
] as const;

const SHORTCUT_LABELS: Record<PeriodShortcut, string> = {
  get today() {
    return panelsText("panels.today");
  },
  get yesterday() {
    return panelsText("panels.yesterday");
  },
  get this_week() {
    return panelsText("panels.thisWeek");
  },
  get last_7_days() {
    return panelsText("panels.last7Days");
  },
  get this_month() {
    return panelsText("panels.thisMonth");
  },
  get last_1_month() {
    return panelsText("panels.last1Month");
  },
  get last_6_months() {
    return panelsText("panels.last6Months");
  },
  get this_year() {
    return panelsText("panels.thisYear");
  },
};

function PeriodPresetMenu({
  displayLabel,
  testId,
  isMobile,
  hideCustomInputs,
  requireBoundedRange,
  shortcuts = DEFAULT_SHORTCUTS,
  allTimeLabel,
  onPreset,
}: {
  displayLabel: string;
  testId: string | undefined;
  isMobile: boolean;
  hideCustomInputs: boolean;
  requireBoundedRange: boolean;
  shortcuts?: readonly PeriodShortcut[];
  allTimeLabel: string;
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
          <span className="min-w-0 flex-1 truncate text-start sm:max-w-[200px]">{displayLabel}</span>
          <ChevronDown className="h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={isMobile ? "start" : "end"} className="w-56 max-w-[calc(100vw-1rem)]">
        {!requireBoundedRange && (
          <>
            <DropdownMenuItem onClick={() => onPreset("all_time")} data-testid="period-preset-all-time">
              {allTimeLabel}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {shortcuts.map((preset) => (
          <DropdownMenuItem
            key={preset}
            onClick={() => onPreset(preset)}
            data-testid={`period-preset-${preset.replaceAll("_", "-")}`}
          >
            {SHORTCUT_LABELS[preset]}
          </DropdownMenuItem>
        ))}
        {!hideCustomInputs && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onPreset("custom")} data-testid="period-preset-custom">
              {uiLabel("customRange")}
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
  maxDate,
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
  maxDate?: Date;
  onOpenRange: (side: "from" | "to") => void;
}) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-fit p-0" data-testid="period-custom-range-dialog">
        <PeriodRangeHeader />
        <DialogBody className="px-2 sm:px-3">
          <Calendar
            mode="range"
            selected={selected}
            onDayClick={onDayClick}
            numberOfMonths={isMobile ? 1 : 2}
            defaultMonth={defaultMonth}
            disabled={maxDate ? { after: maxDate } : undefined}
          />
        </DialogBody>
        {awaitingEndDate && (
          <div className="space-y-2 px-4 text-center text-xs text-muted-foreground">
            <div>{t("panels.nowClickEndDate")}</div>
            {!requireBoundedRange && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenRange("from")}
                  data-testid="period-open-range-from"
                >
                  {t("panels.startDateOnly")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenRange("to")}
                  data-testid="period-open-range-to"
                >
                  {t("panels.endDateOnly")}
                </Button>
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end px-4 pb-4">
          <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
            <X className="me-1 h-3.5 w-3.5" /> {t("panels.close")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PeriodFilterView({
  className,
  testId,
  displayLabel,
  isMobile,
  requireBoundedRange,
  shortcuts,
  allTimeLabel,
  maxDate,
  handlePresetChange,
  hideCustomInputs,
  calendarOpen,
  setCalendarOpen,
  draftFromDate,
  calendarRange,
  handleDayClick,
  fromDateObj,
  toDateObj,
  applyOpenRange,
}: {
  className: string | undefined;
  testId: string | undefined;
  displayLabel: string;
  isMobile: boolean;
  requireBoundedRange: boolean;
  shortcuts?: readonly PeriodShortcut[];
  allTimeLabel: string;
  maxDate?: Date;
  handlePresetChange: (preset: PeriodPreset) => void;
  hideCustomInputs: boolean;
  calendarOpen: boolean;
  setCalendarOpen: Dispatch<SetStateAction<boolean>>;
  draftFromDate: Date | undefined;
  calendarRange: DateRange | undefined;
  handleDayClick: (day: Date) => void;
  fromDateObj: Date | undefined;
  toDateObj: Date | undefined;
  applyOpenRange: (side: "from" | "to") => void;
}) {
  return (
    <div className={cn("flex min-w-0 w-full flex-wrap items-center gap-2 sm:w-auto", className)}>
      <PeriodPresetMenu
        displayLabel={displayLabel}
        testId={testId}
        isMobile={isMobile}
        hideCustomInputs={hideCustomInputs}
        requireBoundedRange={requireBoundedRange}
        shortcuts={shortcuts}
        allTimeLabel={allTimeLabel}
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
          maxDate={maxDate}
          onOpenRange={applyOpenRange}
        />
      )}
    </div>
  );
}

function PeriodRangeHeader() {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <DialogHeader className="px-4 pb-0 pt-4">
      <DialogTitle className="flex items-center justify-between text-sm font-medium">
        {uiLabel("selectDateRange")}
      </DialogTitle>
      <p className="mt-0.5 text-xs text-muted-foreground">{t("panels.clickStartDateThen")}</p>
    </DialogHeader>
  );
}
