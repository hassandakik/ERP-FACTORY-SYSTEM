import { type useProductComparisonChartsState } from "./useProductComparisonChartsState";
import { Input } from "@/components/ui/input";
import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";

export function ProductComparisonCustomPeriods({
  copy,
  customA,
  setCustomA,
  customB,
  setCustomB,
}: Pick<
  ReturnType<typeof useProductComparisonChartsState>,
  "copy" | "customA" | "customB" | "setCustomA" | "setCustomB"
>) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {[
        { label: copy.periodA, value: customA, setter: setCustomA },
        { label: copy.periodB, value: customB, setter: setCustomB },
      ].map(({ label, value, setter }) => (
        <div key={label} className="space-y-2">
          <p className="text-sm font-semibold">{label}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <BrowseRangeNavigation
              className="sm:col-span-2"
              from={value[0]}
              to={value[1]}
              onChange={(from, to) => setter([from, to])}
              scopeKey={`product-comparison:${label}`}
              primary={label === copy.periodA}
              navigationLabel={label}
              showKeyboardDefault
            >
              <div className="grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-xs text-muted-foreground">
                  <span>{copy.from}</span>
                  <Input
                    type="date"
                    className="text-foreground max-sm:h-11 dark:[color-scheme:dark]"
                    value={value[0]}
                    onChange={(event) => setter([event.target.value, value[1]])}
                  />
                </label>
                <label className="space-y-1 text-xs text-muted-foreground">
                  <span>{copy.to}</span>
                  <Input
                    type="date"
                    className="text-foreground max-sm:h-11 dark:[color-scheme:dark]"
                    value={value[1]}
                    onChange={(event) => setter([value[0], event.target.value])}
                  />
                </label>
              </div>
            </BrowseRangeNavigation>
          </div>
        </div>
      ))}
    </div>
  );
}
