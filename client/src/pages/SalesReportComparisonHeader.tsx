// Extracted from ./SalesReportComparison.tsx
import { Button } from "@/components/ui/button";
import { PeriodFilter } from "@/components/ui/period-filter";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/components/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Building2, ChevronDown } from "lucide-react";
import { type ViewFilter } from "./salesReportComparisonModel";
import { SalesReportComparisonExport } from "./SalesReportComparisonExport";
import type { useSalesReportComparisonModel } from "./useSalesReportComparisonState";
import { activationProps } from "@/lib/keyboardActivation";

export function SalesReportComparisonHeader({ sc }: { sc: ReturnType<typeof useSalesReportComparisonModel> }) {
  return (
    <div className="shrink-0 space-y-3 border-b pb-3 sm:px-6 sm:pt-4">
      <PageHeader
        title="Company Comparison"
        subtitle="Compare sales performance across companies"
        onBack={() => sc.navigate("/sales-report")}
      >
        {sc.enabled && (
          <SalesReportComparisonExport
            rows={sc.tableData}
            companies={sc.displayCompanies}
            from={sc.startDate}
            to={sc.endDate}
          />
        )}
      </PageHeader>

      {/* Controls */}
      <ErpMobileFilters
        label="Company comparison filters"
        primary={
          <PeriodFilter
            value={{
              fromDate: sc.startDate,
              toDate: sc.endDate,
              preset: sc.startDate || sc.endDate ? "custom" : "all_time",
            }}
            onChange={(v) => {
              sc.setStartDate(v.fromDate);
              sc.setEndDate(v.toDate);
            }}
            data-testid="input-start-date"
          />
        }
        quick={
          <Popover open={sc.companyPopoverOpen} onOpenChange={sc.setCompanyPopoverOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="gap-2" data-testid="button-company-select">
                <Building2 className="h-4 w-4" />
                {sc.selectedCodes.length === 0 ? "Select Companies" : `${sc.selectedCodes.length} Selected`}
                <ChevronDown className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-2" align="end">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-2 pb-2">
                Select 2 or more companies
              </p>
              <div className="space-y-1">
                {sc.allCompanies.map((c) => (
                  <div
                    key={c.code}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer hover-elevate"
                    {...activationProps(() => sc.toggleCompany(c.code), { role: null })}
                    data-testid={`option-company-${c.code}`}
                  >
                    <Checkbox checked={sc.selectedCodes.includes(c.code)} className="h-4 w-4" />
                    <span className="text-sm">{c.name}</span>
                    <span className="text-xs text-muted-foreground ml-auto">{c.code}</span>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        }
        activeCount={[sc.stockGroupFilter !== "all", sc.viewFilter !== "all"].filter(Boolean).length}
        onClear={() => {
          sc.setStockGroupFilter("all");
          sc.setViewFilter("all");
        }}
        data-testid="sales-comparison-filters"
      >
        {(layout) =>
          layout === "sheet" ? (
            <div className="grid gap-3">
              <Select
                value={sc.stockGroupFilter}
                onValueChange={sc.setStockGroupFilter}
                data-testid="select-stock-group"
              >
                <SelectTrigger className="w-44 h-9">
                  <SelectValue placeholder="All Groups" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Groups</SelectItem>
                  {sc.stockGroups.map((g) => (
                    <SelectItem key={g.id} value={g.name}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex rounded-md border overflow-hidden">
                {(["all", "gaining", "losing"] as ViewFilter[]).map((v) => (
                  <button
                    key={v}
                    onClick={() => sc.setViewFilter(v)}
                    className={`px-3 h-9 text-sm capitalize transition-colors ${
                      sc.viewFilter === v ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
                    }`}
                    data-testid={`filter-${v}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2" data-erp-filter-bar="sales-report-comparison">
              <PeriodFilter
                value={{
                  fromDate: sc.startDate,
                  toDate: sc.endDate,
                  preset: sc.startDate || sc.endDate ? "custom" : "all_time",
                }}
                onChange={(v) => {
                  sc.setStartDate(v.fromDate);
                  sc.setEndDate(v.toDate);
                }}
                data-testid="input-start-date"
              />

              <Popover open={sc.companyPopoverOpen} onOpenChange={sc.setCompanyPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="gap-2" data-testid="button-company-select">
                    <Building2 className="h-4 w-4" />
                    {sc.selectedCodes.length === 0 ? "Select Companies" : `${sc.selectedCodes.length} Selected`}
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-64 p-2" align="end">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-2 pb-2">
                    Select 2 or more companies
                  </p>
                  <div className="space-y-1">
                    {sc.allCompanies.map((c) => (
                      <div
                        key={c.code}
                        className="flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer hover-elevate"
                        {...activationProps(() => sc.toggleCompany(c.code), { role: null })}
                        data-testid={`option-company-${c.code}`}
                      >
                        <Checkbox checked={sc.selectedCodes.includes(c.code)} className="h-4 w-4" />
                        <span className="text-sm">{c.name}</span>
                        <span className="text-xs text-muted-foreground ml-auto">{c.code}</span>
                      </div>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>

              <Select
                value={sc.stockGroupFilter}
                onValueChange={sc.setStockGroupFilter}
                data-testid="select-stock-group"
              >
                <SelectTrigger className="w-44 h-9">
                  <SelectValue placeholder="All Groups" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Groups</SelectItem>
                  {sc.stockGroups.map((g) => (
                    <SelectItem key={g.id} value={g.name}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex rounded-md border overflow-hidden">
                {(["all", "gaining", "losing"] as ViewFilter[]).map((v) => (
                  <button
                    key={v}
                    onClick={() => sc.setViewFilter(v)}
                    className={`px-3 h-9 text-sm capitalize transition-colors ${
                      sc.viewFilter === v ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
                    }`}
                    data-testid={`filter-${v}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          )
        }
      </ErpMobileFilters>
    </div>
  );
}
