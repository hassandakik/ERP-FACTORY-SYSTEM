import { type useProductComparisonChartsState } from "./useProductComparisonChartsState";
import { CalendarDays } from "lucide-react";
import { Input } from "@/components/ui/input";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";

export function ProductComparisonAnchorDate({
  period,
  copy,
  day,
  setDay,
  month,
  setMonth,
  year,
  setYear,
}: Pick<
  ReturnType<typeof useProductComparisonChartsState>,
  "copy" | "day" | "month" | "period" | "setDay" | "setMonth" | "setYear" | "year"
>) {
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <CalendarDays className="h-3.5 w-3.5" />
        {period === "day" ? copy.day : period === "month" ? copy.month : copy.year}
      </span>
      {period === "day" ? (
        <BrowseDateNavigation value={day} onChange={setDay} scopeKey="product-comparison-day">
          <Input
            type="date"
            aria-label={copy.day}
            className="text-foreground max-sm:h-11 dark:[color-scheme:dark]"
            value={day}
            onChange={(event) => setDay(event.target.value)}
            data-testid="product-comparison-anchor-day"
          />
        </BrowseDateNavigation>
      ) : period === "month" ? (
        <BrowseDateNavigation value={month} onChange={setMonth} scopeKey="product-comparison-month" unit="month">
          <Input
            type="month"
            aria-label={copy.month}
            className="text-foreground max-sm:h-11 dark:[color-scheme:dark]"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            data-testid="product-comparison-anchor-month"
          />
        </BrowseDateNavigation>
      ) : (
        <BrowseDateNavigation
          value={year}
          onChange={setYear}
          scopeKey="product-comparison-year"
          unit="year"
          min="1900"
          max="2200"
        >
          <Input
            type="number"
            aria-label={copy.year}
            min="1900"
            max="2200"
            className="text-foreground max-sm:h-11 dark:[color-scheme:dark]"
            value={year}
            onChange={(event) => setYear(event.target.value)}
            data-testid="product-comparison-anchor-year"
          />
        </BrowseDateNavigation>
      )}
    </div>
  );
}
