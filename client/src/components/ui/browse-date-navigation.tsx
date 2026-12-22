import { toIsoLocalDate } from "@/lib/format/dates";
import { type ReactNode } from "react";
import { useLocation } from "wouter";
import { DateNavigation } from "./date-navigation";
import {
  jumpBrowseValue,
  stepBrowseValue,
  jumpMonthSet,
  stepMonthSet,
  type BrowseDateUnit,
} from "@/lib/browse-date-navigation";
import {
  jumpDateRange,
  browsingAnchor,
  stepDateRange,
  type DateNavigationBounds,
  type DateNavigationUnit,
} from "@/lib/date-navigation";
import type { PeriodFilterValue } from "@/lib/period-filter-types";

type CommonProps = {
  children: ReactNode;
  scopeKey: string;
  primary?: boolean;
  active?: boolean;
  className?: string;
  navigationLabel?: string;
  showKeyboardDefault?: boolean;
  previousTestId?: string;
  nextTestId?: string;
};

/** A standalone read filter, retaining the existing native input and its setter. */
export function BrowseDateNavigation({
  value,
  onChange,
  unit = "day",
  min,
  max,
  scopeKey,
  primary = true,
  ...props
}: CommonProps & {
  value: string;
  onChange: (value: string) => void;
  unit?: BrowseDateUnit;
  min?: string;
  max?: string;
}) {
  const [route] = useLocation();
  const step = (direction: -1 | 1) =>
    stepBrowseValue(value || jumpBrowseValue(toIsoLocalDate(new Date()), unit) || "", direction, unit, min, max);
  const jump = (date: string) => jumpBrowseValue(date, unit, min, max);
  return (
    <DateNavigation
      {...props}
      scopeKey={JSON.stringify([route, scopeKey, unit])}
      primary={primary}
      unit={unit}
      canStep={(direction) => !!step(direction)}
      onStep={(direction) => {
        const next = step(direction);
        if (next) onChange(next);
      }}
      canJump={(date) => !!jump(date)}
      onJump={(date) => {
        const next = jump(date);
        if (next) onChange(next);
      }}
    />
  );
}

/** Shift both endpoints in one operation; keep open endpoints and all original input UI. */
export function BrowseRangeNavigation({
  from,
  to,
  onChange,
  scopeKey,
  primary = true,
  unit = "day",
  bounds,
  accept,
  ...props
}: CommonProps & {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  unit?: DateNavigationUnit;
  bounds?: DateNavigationBounds;
  accept?: (from: string, to: string) => boolean;
}) {
  const [route] = useLocation();
  const value: PeriodFilterValue = { fromDate: from, toDate: to, preset: from || to ? "custom" : "all_time" };
  const valid = (next?: PeriodFilterValue) =>
    next && (!accept || accept(next.fromDate, next.toDate)) ? next : undefined;
  const step = (direction: -1 | 1) =>
    valid(stepDateRange(browsingAnchor(value, toIsoLocalDate(new Date())), direction, unit, bounds));
  const jump = (date: string) => valid(jumpDateRange(value, date, bounds));
  const apply = (next?: PeriodFilterValue) => {
    if (next) onChange(next.fromDate, next.toDate);
  };
  return (
    <DateNavigation
      {...props}
      scopeKey={JSON.stringify([route, scopeKey, unit])}
      primary={primary}
      unit={unit}
      canStep={(direction) => !!step(direction)}
      onStep={(direction) => apply(step(direction))}
      canJump={(date) => !!jump(date)}
      onJump={(date) => apply(jump(date))}
    />
  );
}

/** Navigation of actual selected matrix months, separate from the staged Add Month picker. */
export function BrowseMonthSetNavigation({
  months,
  onChange,
  scopeKey,
  primary = true,
  ...props
}: CommonProps & { months: readonly string[]; onChange: (months: string[]) => void }) {
  const [route] = useLocation();
  const step = (direction: -1 | 1) =>
    stepMonthSet(months.length ? months : [toIsoLocalDate(new Date()).slice(0, 7)], direction);
  const jump = (date: string) => jumpMonthSet(months, date);
  return (
    <DateNavigation
      {...props}
      scopeKey={JSON.stringify([route, scopeKey])}
      primary={primary}
      unit="month"
      canStep={(direction) => !!step(direction)}
      onStep={(direction) => {
        const next = step(direction);
        if (next) onChange(next);
      }}
      canJump={(date) => !!jump(date)}
      onJump={(date) => {
        const next = jump(date);
        if (next) onChange(next);
      }}
    />
  );
}
