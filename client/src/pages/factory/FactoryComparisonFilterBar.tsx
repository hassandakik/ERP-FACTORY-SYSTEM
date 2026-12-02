import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ComparisonRow } from "./factoryDocumentPriceComparison";
import { activityOptions, categoryKey, categoryLabel, defaultComparisonFilters, outcomeOptions, rangeFields, type ComparisonFilters, type SortKey } from "./factoryComparisonFilters";

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const sortOptions = [
  {key:"original",label:"Document order"}, {key:"articleCode",label:"Article code"},
  {key:"name",label:"Item name"}, {key:"category",label:"Category"}, {key:"status",label:"Status"},
  ...rangeFields,
];
export function FactoryComparisonFilters({ rows, visibleCount, filters, onChange, names }: {
  rows: readonly ComparisonRow[];
  visibleCount: number;
  filters: ComparisonFilters;
  onChange: (next: ComparisonFilters) => void;
  names: ReadonlyMap<string, string>;
}) {
  const set = <K extends keyof ComparisonFilters>(key: K, value: ComparisonFilters[K]) => onChange({...filters,[key]:value});
  const categories = [...new Set(rows.map(categoryKey))].sort((a,b)=>categoryLabel(a,names).localeCompare(categoryLabel(b,names)));
  const statuses = [...new Set(rows.map(row=>row.status))].sort();
  const activeRanges = rangeFields.filter(({key})=>filters.ranges[key]?.min || filters.ranges[key]?.max).length;
  return <section className="rounded-lg border bg-card p-3 space-y-3" aria-label="Comparison filters">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="text-sm font-semibold">Filters <span className="font-normal text-muted-foreground">· {visibleCount} of {rows.length} lines</span></div>
      <Button variant="outline" size="sm" onClick={()=>onChange(defaultComparisonFilters())}>Clear all filters</Button>
    </div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <label className="space-y-1 text-xs">Search item / article / category<Input className="h-9" value={filters.search} onChange={e=>set("search",e.target.value)} placeholder="Search…" /></label>
      <label className="space-y-1 text-xs">Outcome<select className={selectClass} value={filters.outcome} onChange={e=>set("outcome",e.target.value)}>
        {outcomeOptions.map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="space-y-1 text-xs">Status<select className={selectClass} value={filters.status} onChange={e=>set("status",e.target.value)}>
        <option value="all">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}
      </select></label>
      <label className="space-y-1 text-xs">Category<select className={selectClass} value={filters.category} onChange={e=>set("category",e.target.value)}>
        <option value="all">All categories</option>{categories.map(c=><option key={c} value={c}>{categoryLabel(c,names)}</option>)}
      </select></label>
      <label className="space-y-1 text-xs">Product activity<select className={selectClass} value={filters.activity} onChange={e=>set("activity",e.target.value)}>
        {activityOptions.map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="space-y-1 text-xs">Sort by<select className={selectClass} value={filters.sort} onChange={e=>set("sort",e.target.value as SortKey)}>
        {sortOptions.map(({key,label})=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="space-y-1 text-xs">Sort direction<select className={selectClass} value={filters.descending?"desc":"asc"} disabled={filters.sort==="original"} onChange={e=>set("descending",e.target.value==="desc")}>
        <option value="asc">Ascending / A–Z</option><option value="desc">Descending / Z–A</option>
      </select></label>
    </div>
    <details className="rounded-md border p-2">
      <summary className="cursor-pointer text-sm font-medium">Advanced numeric filters ({activeRanges} active)</summary>
      <div className="grid gap-3 pt-3 sm:grid-cols-2 xl:grid-cols-3">
        {rangeFields.map(({key,label})=>{
          const range = filters.ranges[key] ?? {min:"",max:""};
          const invalid = range.min!=="" && range.max!=="" && Number(range.min)>Number(range.max);
          return <fieldset key={key} className="min-w-0 space-y-1">
            <legend className="text-xs">{label}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["min","max"] as const).map(bound=><Input key={bound} type="number" step="any" className="h-8" aria-label={label+" "+bound} aria-invalid={invalid} placeholder={bound==="min"?"Min":"Max"} value={range[bound]} onChange={e=>set("ranges",{...filters.ranges,[key]:{...range,[bound]:e.target.value}})} />)}
            </div>
            {invalid && <p className="text-xs text-destructive">Minimum exceeds maximum.</p>}
          </fieldset>;
        })}
      </div>
    </details>
  </section>;
}
