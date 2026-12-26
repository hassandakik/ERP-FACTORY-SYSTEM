// Extracted from ./SalesReportComparison.tsx
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

type SalesReportComparisonState = ReturnType<typeof useSalesReportComparisonModel>;

function CompanyOptionList({ sc }: { sc: SalesReportComparisonState }) {
  return (
    <div className="space-y-1">
      {sc.allCompanies.map((c) => (
        <div
          key={c.code}
          className="flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer hover-elevate"
          {...activationProps(() => sc.toggleCompany(c.code), { role: null })}
          data-testid={`option-company-${c.code}`}
        >
          <Checkbox checked={sc.selectedCodes.includes(c.code)} className="h-4 w-4" aria-label={c.name} />
          <span className="text-sm">{c.name}</span>
          <span className="text-xs text-muted-foreground ms-auto">{c.code}</span>
        </div>
      ))}
    </div>
  );
}

function ComparisonPeriod({ sc }: { sc: SalesReportComparisonState }) {
  return (
    <ReportPeriodFilter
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
  );
}

function CompanyPicker({ sc }: { sc: SalesReportComparisonState }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <Popover open={sc.companyPopoverOpen} onOpenChange={sc.setCompanyPopoverOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="gap-2" data-testid="button-company-select">
          <Building2 className="h-4 w-4" />
          {sc.selectedCodes.length === 0
            ? t("sales-report.selectCompanies")
            : t("sales-report.selected", { count: String(sc.selectedCodes.length) })}
          <ChevronDown className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="end" aria-label={t("sales-report.selectCompanies")}>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-2 pb-2">
          {t("sales-report.select2OrMore")}
        </p>
        <CompanyOptionList sc={sc} />
      </PopoverContent>
    </Popover>
  );
}

function GroupAndResultFilters({ sc }: { sc: SalesReportComparisonState }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <>
      <Select value={sc.stockGroupFilter} onValueChange={sc.setStockGroupFilter} data-testid="select-stock-group">
        <SelectTrigger className="w-44 h-9" aria-label={t("sales-report.stockGroup")}>
          <SelectValue placeholder={t("sales-report.allGroups")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("sales-report.allGroups")}</SelectItem>
          {sc.stockGroups.map((g) => (
            <SelectItem key={g.id} value={g.name}>
              {g.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex rounded-md border overflow-hidden">
        {(["all", "gaining", "losing"] as const satisfies readonly ViewFilter[]).map((v) => (
          <button
            key={v}
            onClick={() => sc.setViewFilter(v)}
            className={`px-3 h-9 text-sm capitalize transition-colors ${
              sc.viewFilter === v ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
            }`}
            data-testid={`filter-${v}`}
          >
            {t(`sales-report.${v}`)}
          </button>
        ))}
      </div>
    </>
  );
}

export function SalesReportComparisonHeader({ sc }: { sc: ReturnType<typeof useSalesReportComparisonModel> }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <div className="shrink-0 space-y-3 border-b pb-3 sm:px-6 sm:pt-4">
      <PageHeader
        title={t("sales-report.companyComparison")}
        subtitle={t("sales-report.compareSalesPerformanceAcross")}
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
        label={t("sales-report.companyComparisonFilters")}
        primary={<ComparisonPeriod sc={sc} />}
        quick={<CompanyPicker sc={sc} />}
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
              <GroupAndResultFilters sc={sc} />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2" data-erp-filter-bar="sales-report-comparison">
              <ComparisonPeriod sc={sc} />
              <CompanyPicker sc={sc} />
              <GroupAndResultFilters sc={sc} />
            </div>
          )
        }
      </ErpMobileFilters>
    </div>
  );
}
