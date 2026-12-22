import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { type PeriodFilterValue } from "@/components/ui/period-filter";
import { SearchField } from "@/components/ui/search-field";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import type { MasterBaleOptions } from "@shared/factoryMasterBaleContracts";
const allPeriod: PeriodFilterValue = { fromDate: "", toDate: "", preset: "all_time" };

export function useMasterBaleFilters(setPage: (page: number) => void) {
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState("");
  const [location, setLocation] = useState("");
  const [period, setPeriod] = useState(allPeriod);
  const { fromDate: from, toDate: to } = period;
  const changeFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    setPage(1);
  };
  const changePeriod = (value: PeriodFilterValue) => {
    setPeriod(value);
    setPage(1);
  };
  const clearFilters = () => {
    setSearch("");
    setProduct("");
    setLocation("");
    changePeriod(allPeriod);
  };

  return {
    search,
    from,
    to,
    location,
    product,
    period,
    changePeriod,
    clearFilters,
    onSearch: (value: string) => changeFilter(setSearch, value),
    onProduct: (value: string) => changeFilter(setProduct, value === "all" ? "" : value),
    onLocation: (value: string) => changeFilter(setLocation, value === "all" ? "" : value),
  };
}
export function MasterBaleFilters({
  model,
  options,
}: {
  model: ReturnType<typeof useMasterBaleFilters>;
  options?: MasterBaleOptions;
}) {
  const { search, from, to, location, product, period, changePeriod, clearFilters, onSearch, onLocation } = model;
  const searchFilter = (
    <div className="space-y-1">
      <Label htmlFor="master-search">Search</Label>
      <SearchField
        id="master-search"
        aria-label="Search"
        placeholder="Reference or product"
        maxLength={120}
        value={search}
        onValueChange={onSearch}
      />
    </div>
  );
  return (
    <MobileFilters
      label="Master bale filters"
      quick={searchFilter}
      activeCount={[product, location, from || to].filter(Boolean).length}
      canClear={Boolean(search || product || location || from || to)}
      onClear={clearFilters}
      data-testid="master-bales-filters"
    >
      {(layout) => (
        <div className="grid items-end gap-3 rounded-lg border p-3 sm:grid-cols-2 xl:grid-cols-5">
          {layout === "inline" && searchFilter}
          {renderProductFilter(model, options)}
          <div className="space-y-1">
            <Label htmlFor="master-filter-location">Location</Label>
            <Select value={location || "all"} onValueChange={onLocation}>
              <SelectTrigger id="master-filter-location" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All locations</SelectItem>
                {options?.locations.map((l) => (
                  <SelectItem key={l.id} value={String(l.id)}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <span className="text-sm font-medium">Period</span>
            <ReportPeriodFilter value={period} onChange={changePeriod} />
          </div>
          {layout === "inline" && (
            <Button
              variant="outline"
              className="min-h-11 justify-self-start sm:min-h-9"
              disabled={!search && !product && !location && !from && !to}
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          )}
        </div>
      )}
    </MobileFilters>
  );
}

function renderProductFilter(model: ReturnType<typeof useMasterBaleFilters>, options?: MasterBaleOptions) {
  const { product, onProduct } = model;
  return (
    <div className="space-y-1">
      <Label htmlFor="master-filter-product">Product</Label>
      <Select value={product || "all"} onValueChange={onProduct}>
        <SelectTrigger id="master-filter-product" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All products</SelectItem>
          {options?.products.map((p) => (
            <SelectItem key={p.id} value={String(p.id)}>
              {p.code} — {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
