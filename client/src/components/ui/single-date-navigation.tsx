import type { ReactNode } from "react";
import { PeriodDateNavigation } from "./date-navigation";

/** For browsing a single date. Empty means the existing unfiltered view. */
export function SingleDateNavigation({
  date,
  onChange,
  scopeKey,
  primary = true,
  previousTestId,
  nextTestId,
  children,
}: {
  date: string;
  onChange: (date: string) => void;
  scopeKey: string;
  primary?: boolean;
  previousTestId?: string;
  nextTestId?: string;
  children: ReactNode;
}) {
  return (
    <PeriodDateNavigation
      scopeKey={scopeKey}
      primary={primary}
      unit="day"
      jumpMode="day"
      previousTestId={previousTestId}
      nextTestId={nextTestId}
      value={{ fromDate: date, toDate: date, preset: date ? "custom" : "all_time" }}
      onChange={(value) => onChange(value.fromDate)}
    >
      {children}
    </PeriodDateNavigation>
  );
}
