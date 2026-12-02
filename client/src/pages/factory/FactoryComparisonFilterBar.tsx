import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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

function FilterMultiSelect({ label, values, onChange, options, allLabel }: {
  label: string; values: string[]; onChange: (values: string[]) => void;
  options: readonly (readonly [string, string])[]; allLabel: string;
}) {
  const selectedLabel = values.length === 0 ? allLabel : values.length === 1
    ? options.find(([key]) => key === values[0])?.[1] ?? values[0]
    : `${values.length} selected`;
  return <div className="min-w-0 space-y-1.5">
    <div className="text-xs font-medium text-muted-foreground">{label}</div>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="w-full min-w-0 justify-between font-normal"
          aria-label={`${label}: ${selectedLabel}`}>
          <span className="truncate">{selectedLabel}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[var(--radix-dropdown-menu-trigger-width)]">
        <DropdownMenuCheckboxItem checked={values.length === 0} onSelect={event => event.preventDefault()}
          onCheckedChange={() => onChange([])}>{allLabel}</DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {options.map(([key, name]) => <DropdownMenuCheckboxItem key={key} checked={values.includes(key)}
          onSelect={event => event.preventDefault()}
          onCheckedChange={checked => onChange(checked ? [...values, key] : values.filter(value => value !== key))}>
          {name}
        </DropdownMenuCheckboxItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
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
      <FilterMultiSelect label="Outcome" values={filters.outcome} onChange={v=>set("outcome",v)} allLabel="All outcomes" options={outcomeOptions.filter(([key])=>key!=="all")} />
      <FilterMultiSelect label="Status" values={filters.status} onChange={v=>set("status",v)} allLabel="All statuses" options={statuses.map(s=>[s,s] as const)} />
      <FilterMultiSelect label="Category" values={filters.category} onChange={v=>set("category",v)} allLabel="All categories" options={categories.map(c=>[c,categoryLabel(c,names)] as const)} />
      <FilterSelect label="Sort by" value={filters.sort} onChange={v=>set("sort",v as SortKey)} options={sortOptions.map(({key,label})=>[key,label] as const)} />
      <FilterSelect label="Sort direction" value={filters.descending?"desc":"asc"} disabled={filters.sort==="original"} onChange={v=>set("descending",v==="desc")} options={[["asc","Ascending / A–Z"],["desc","Descending / Z–A"]]} />
    </div>
  </section>;
}
