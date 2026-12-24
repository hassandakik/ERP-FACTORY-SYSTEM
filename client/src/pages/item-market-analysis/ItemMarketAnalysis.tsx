import { MarketSummary, CompanySummaries } from "./marketSummary";
import { BarChart3, Building2, ChevronDown, Download, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { ErpPendingButton } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatNumber } from "@/lib/formatNumber";

import { type ProfitDirectionFilter } from "./itemMarketAnalysisParts";
import { useItemMarketAnalysisModel } from "./itemMarketAnalysisModel";
import { ItemMarketAnalysisTable } from "./ItemMarketAnalysisTable";
import { voidAsync } from "@/lib/voidAsync";
import { MarketStockGroupPicker } from "./MarketStockGroupPicker";

export default function ItemMarketAnalysis() {
  const m = useItemMarketAnalysisModel();

  if (m.selectedCompany && m.selectedCompany.companyType !== "erp") {
    return (
      <div className="w-full min-w-0 max-w-full p-4 sm:p-6">
        <PageHeader title="Market Price Analysis" />
        <div className="mt-6 rounded-xl border p-6 text-sm text-muted-foreground">
          Item Market Analysis is available for ERP companies only.
        </div>
      </div>
    );
  }

  // The main KPI must match Sales Report's posted Cost Profit, not a revalued purchase-cost scenario.
  const isExportUnavailable = () =>
    m.isLoading || m.isFetching || !m.data || !!m.isError || m.search.trim() !== m.debouncedSearch;
  return (
    <div className="w-full min-w-0 max-w-full space-y-5 p-0 sm:p-6">
      <PageHeader
        title="Market Price Analysis"
        meta={
          <span>
            Imports, sales and modeled profit at the selected purchase cost
            {m.multiCompany
              ? ` · ${m.selectedCompanyIds.length} companies selected`
              : m.selectedCompanyNames[0]?.name
                ? ` · ${m.selectedCompanyNames[0].name}`
                : ""}
          </span>
        }
      >
        <ErpPendingButton
          variant="outline"
          size="sm"
          onClick={voidAsync(m.handleExportExcel)}
          disabled={isExportUnavailable()}
          pending={m.isExporting}
          pendingLabel="Exporting..."
          data-testid="button-item-market-export-excel"
        >
          {!m.isExporting && <Download className="me-2 h-4 w-4" />}
          Export Excel
        </ErpPendingButton>
        <Button variant="outline" size="sm" onClick={voidAsync(() => m.refetch())} disabled={m.isFetching}>
          <RefreshCw className={`me-2 h-4 w-4 ${m.isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </PageHeader>

      <MarketSummary model={m} />

      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
        <ReportPeriodFilter value={m.period} onChange={m.setPeriod} data-testid="period-filter-item-market-analysis" />
        <SearchField
          value={m.search}
          onValueChange={m.setSearch}
          placeholder="Search item code or name"
          wrapperClassName="min-w-[220px] flex-1 sm:max-w-sm"
          data-testid="input-item-market-search"
        />
        <Popover open={m.companyPopoverOpen} onOpenChange={m.setCompanyPopoverOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className="w-full sm:w-[190px] justify-between"
              data-testid="button-item-market-companies"
            >
              <span className="flex items-center gap-2">
                <Building2 className="h-4 w-4" />
                {companyCount(m.selectedCompanyIds.length)}
              </span>
              <ChevronDown className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-2" align="start" aria-label="Compare ERP companies">
            <div className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Compare ERP companies
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {m.erpCompanies.map((company) => (
                <label
                  key={company.id}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-muted"
                >
                  <Checkbox
                    checked={m.selectedCompanyIds.includes(company.id)}
                    onCheckedChange={() => m.toggleCompany(company.id)}
                    className="h-4 w-4"
                    data-testid={`option-item-market-company-${company.id}`}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{company.name}</span>
                  <span className="text-xs text-muted-foreground">{company.code}</span>
                </label>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <MarketStockGroupPicker {...{ m }} />
        <Select
          value={m.profitDirection}
          onValueChange={(value) => {
            m.setProfitDirection(value as ProfitDirectionFilter);
            m.setExpandedItemCode(null);
            m.setExpandedSalePriceKey(null);
          }}
        >
          {renderProfitDirection()}
          <SelectContent>
            <SelectItem value="all">All Profit</SelectItem>
            <SelectItem value="gaining">Gaining</SelectItem>
            <SelectItem value="losing">Losing</SelectItem>
            <SelectItem value="none">None</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant={m.includeOffloadingCost ? "default" : "outline"}
          onClick={() => m.setIncludeOffloadingCost((current) => !current)}
          data-testid="button-item-market-offloading-cost"
        >
          {m.includeOffloadingCost ? "Cost + Offloading" : "Cost Only"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Profit, margin, company totals and profit filters use the selected purchase cost. Where USD purchase rates are
        unavailable, posted historical profit is retained. No accounting entries are changed.
      </p>

      <CompanySummaries model={m} />

      {m.isError && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {m.error?.message || "Failed to load item market analysis."}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        <ItemPerformanceHeading m={m} exportUnavailable={isExportUnavailable()} />
        {m.columnRules.controls && <div className="space-y-2 px-4 pt-3">{m.columnRules.controls}</div>}
        <ItemMarketAnalysisTable m={m} />
        {!m.isLoading && m.visibleRowCount < m.totalVisibleSourceRows && (
          <div className="flex items-center justify-between border-t px-4 py-3">
            <div className="text-xs text-muted-foreground">
              Showing {formatNumber(Math.min(m.visibleRowCount, m.totalVisibleSourceRows))} of{" "}
              {formatNumber(m.totalVisibleSourceRows)} items
            </div>
            <Button variant="outline" size="sm" onClick={() => m.setVisibleRowCount((count) => count + 250)}>
              Load 250 more
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function renderProfitDirection() {
  return (
    <SelectTrigger
      className="w-[150px]"
      aria-label="Profit direction"
      data-testid="select-item-market-profit-direction"
    >
      <SelectValue placeholder="All Profit" />
    </SelectTrigger>
  );
}

function companyCount(count: number) {
  return count === 1 ? "1 Company" : `${count} Companies`;
}

function ItemPerformanceHeading({
  m,
  exportUnavailable,
}: {
  m: ReturnType<typeof useItemMarketAnalysisModel>;
  exportUnavailable: boolean;
}) {
  return (
    <div className="flex items-center gap-2 border-b px-4 py-3">
      <BarChart3 className="h-4 w-4 text-muted-foreground" />
      <div className="font-medium">Item performance</div>
      <div className="ms-auto hidden text-xs text-muted-foreground lg:block">
        {m.multiCompany
          ? "Items are matched by code · expand Companies to compare each company"
          : "Historical item performance for this company"}
      </div>
      <ErpPendingButton
        variant="outline"
        size="sm"
        className="ms-auto shrink-0 lg:ms-0"
        onClick={voidAsync(m.handleExportExcel)}
        disabled={exportUnavailable}
        pending={m.isExporting}
        pendingLabel="Exporting..."
        data-testid="button-item-market-export-excel-table"
      >
        {!m.isExporting && <Download className="me-2 h-4 w-4" />}
        Export Excel
      </ErpPendingButton>
    </div>
  );
}
