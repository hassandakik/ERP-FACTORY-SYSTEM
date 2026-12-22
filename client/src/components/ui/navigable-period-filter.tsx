import type { ComponentProps } from "react";
import { PeriodDateNavigation } from "./date-navigation";
import { PeriodFilter } from "./period-filter";
import type { DateNavigationUnit } from "@/lib/date-navigation";
import { toIsoLocalDate } from "@/lib/format/dates";

type Props = ComponentProps<typeof PeriodFilter> & {
  scopeKey: string;
  unit?: DateNavigationUnit;
  active?: boolean;
  primary?: boolean;
  jumpMode?: "range" | "day";
};

/** Keep the existing picker, state and date restrictions while adding shared stepping. */
export function NavigablePeriodFilter({
  scopeKey,
  unit = "day",
  active = true,
  primary = true,
  jumpMode = "day",
  ...picker
}: Props) {
  return (
    <PeriodDateNavigation
      scopeKey={scopeKey}
      unit={unit}
      active={active}
      primary={primary}
      jumpMode={jumpMode}
      value={picker.value}
      onChange={picker.onChange}
      bounds={{
        requireBoundedRange: picker.requireBoundedRange,
        maxDate: picker.maxDate ? toIsoLocalDate(picker.maxDate) : undefined,
      }}
    >
      <PeriodFilter {...picker} />
    </PeriodDateNavigation>
  );
}
