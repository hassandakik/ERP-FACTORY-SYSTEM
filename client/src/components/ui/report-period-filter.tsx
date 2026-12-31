import { useLayoutEffect, useState, type ComponentProps } from "react";
import { useLocation } from "wouter";
import { PeriodDateNavigation } from "./date-navigation";
import { PeriodFilter } from "./period-filter";
import type { DateNavigationUnit } from "@/lib/date-navigation";
import type { PeriodFilterValue, PeriodPreset } from "@/lib/period-filter-types";
import { COMPANY_WORKSPACE_TRANSITION_EVENT } from "@/lib/companyWorkspaceEvents";
import { toIsoLocalDate } from "@/lib/format/dates";

type Props = ComponentProps<typeof PeriodFilter> & {
  scopeKey?: string;
  primary?: boolean;
  active?: boolean;
  jumpMode?: "range" | "day";
  /** Optional calendar cadence for a report initially opened at a specific month. */
  initialUnit?: DateNavigationUnit;
  /** Retain existing URL synchronization where a report already supported date jumps. */
  onNavigate?: (value: PeriodFilterValue) => void;
};

export function periodNavigationUnit(preset: PeriodPreset): DateNavigationUnit {
  switch (preset) {
    case "this_week":
    case "last_7_days":
      return "week";
    case "this_month":
    case "last_1_month":
    case "last_6_months":
      return "month";
    case "this_year":
      return "year";
    default:
      return "day";
  }
}

export function ReportPeriodFilter(props: Props) {
  const [route] = useLocation();
  const scope = JSON.stringify([route, props.scopeKey ?? "", props.active ?? true]);
  return <ScopedReportPeriodFilter key={scope} {...props} scopeKey={scope} />;
}
/** Phones keep the page's period in view beside More; see `pageHeaderActionList`. */
ReportPeriodFilter.isPagePeriod = true;

function ScopedReportPeriodFilter({
  scopeKey = "",
  primary = true,
  active = true,
  jumpMode = "range",
  initialUnit = "day",
  onNavigate,
  ...picker
}: Props) {
  const [cadence, setCadence] = useState(() => ({
    from: picker.value.fromDate,
    to: picker.value.toDate,
    unit: picker.value.preset === "custom" ? initialUnit : periodNavigationUnit(picker.value.preset),
  }));
  useLayoutEffect(() => {
    const clear = () => setCadence({ from: "", to: "", unit: "day" });
    window.addEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, clear);
    return () => window.removeEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, clear);
  }, []);
  const remember = (next: PeriodFilterValue, unit: DateNavigationUnit) =>
    setCadence({ from: next.fromDate, to: next.toDate, unit });
  const matches = cadence.from === picker.value.fromDate && cadence.to === picker.value.toDate;
  const unit =
    picker.value.preset !== "custom" ? periodNavigationUnit(picker.value.preset) : matches ? cadence.unit : initialUnit;
  // A parent can normalize preset values to custom. Keep cadence only for the
  // range we actually emitted, never for an unrelated external filter change.
  useLayoutEffect(() => {
    if (!matches) {
      setCadence({
        from: picker.value.fromDate,
        to: picker.value.toDate,
        unit: picker.value.preset === "custom" ? initialUnit : periodNavigationUnit(picker.value.preset),
      });
    }
  }, [matches, picker.value.fromDate, picker.value.toDate, picker.value.preset, initialUnit]);
  const navigate = (next: PeriodFilterValue, nextUnit: DateNavigationUnit) => {
    remember(next, nextUnit);
    (onNavigate ?? picker.onChange)(next);
  };

  return (
    <PeriodDateNavigation
      scopeKey={scopeKey}
      unit={unit}
      primary={primary}
      active={active}
      jumpMode={jumpMode}
      value={picker.value}
      onChange={(next) => navigate(next, unit)}
      onJumpChange={(next) => navigate(next, jumpMode === "day" || picker.value.preset === "all_time" ? "day" : unit)}
      bounds={{
        requireBoundedRange: picker.requireBoundedRange,
        maxDate: picker.maxDate ? toIsoLocalDate(picker.maxDate) : undefined,
      }}
    >
      <PeriodFilter
        {...picker}
        onChange={(next) => {
          remember(next, periodNavigationUnit(next.preset));
          picker.onChange(next);
        }}
      />
    </PeriodDateNavigation>
  );
}
