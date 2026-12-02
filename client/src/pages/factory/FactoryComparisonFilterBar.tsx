import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ComparisonRow } from "./factoryDocumentPriceComparison";
import { categoryKey, categoryLabel, defaultComparisonFilters, outcomeOptions, type ComparisonFilters, type SortKey } from "./factoryComparisonFilters";

const sortOptions = [
  {key:"original",label:"Document order"}, {key:"articleCode",label:"Article code"},
  {key:"name",label:"Item name"}, {key:"category",label:"Category"}, {key:"status",label:"Status"},
  {key:"quantity",label:"Quantity"}, {key:"documentUnit",label:"Document price"},
  {key:"currentUnit",label:"Selling price"}, {key:"documentAmount",label:"Document value"},
  {key:"currentAmount",label:"Selling value"}, {key:"difference",label:"Gain / shortfall"},
  {key:"unitDifference",label:"Difference / bale"},
];

function FilterSelect({ label, value, onChange, options, disabled }: {
  label: string; value: string; onChange: (value: string) => void;
  options: readonly (readonly [string, string])[]; disabled?: boolean;
}) {
  return <div className="min-w-0 space-y-1.5">
    <div className="text-xs font-medium text-muted-foreground">{label}</div>
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([key, name])=><SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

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
  return <section className="rounded-xl border bg-card p-3 sm:p-4 space-y-3" aria-label="Comparison filters">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-sm font-semibold"><SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> Filters <span className="font-normal text-muted-foreground">· {visibleCount} of {rows.length} lines</span></div>
      <Button variant="ghost" size="sm" onClick={()=>onChange(defaultComparisonFilters())}>Clear all filters</Button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <div className="min-w-0 space-y-1.5">
        <div className="text-xs font-medium text-muted-foreground">Search</div>
        <SearchField value={filters.search} onValueChange={value=>set("search",value)} placeholder="Item / article / category" aria-label="Search item / article / category" />
      </div>
      <FilterSelect label="Outcome" value={filters.outcome} onChange={v=>set("outcome",v)} options={outcomeOptions} />
      <FilterSelect label="Status" value={filters.status} onChange={v=>set("status",v)} options={[["all","All statuses"],...statuses.map(s=>[s,s] as const)]} />
      <FilterSelect label="Category" value={filters.category} onChange={v=>set("category",v)} options={[["all","All categories"],...categories.map(c=>[c,categoryLabel(c,names)] as const)]} />
      <FilterSelect label="Sort by" value={filters.sort} onChange={v=>set("sort",v as SortKey)} options={sortOptions.map(({key,label})=>[key,label] as const)} />
      <FilterSelect label="Sort direction" value={filters.descending?"desc":"asc"} disabled={filters.sort==="original"} onChange={v=>set("descending",v==="desc")} options={[["asc","Ascending / A–Z"],["desc","Descending / Z–A"]]} />
    </div>
  </section>;
}
