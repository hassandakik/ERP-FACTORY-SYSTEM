import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { PageHeader } from "@/components/PageHeader";

import { useAnalyticsLegacy } from "../analyticslegacy/useAnalyticsLegacy";
import { BalanceSectionsPanel } from "../analyticslegacy/components/BalanceSectionsPanel";
import { SupplierBalancesPanel } from "../analyticslegacy/components/SupplierBalancesPanel";
import { ExpenseSectionsPanel } from "../analyticslegacy/components/ExpenseSectionsPanel";
import { SalesSectionPanel } from "../analyticslegacy/components/SalesSectionPanel";
import { ContainersSectionPanel } from "../analyticslegacy/components/ContainersSectionPanel";
import { AnalyticsExportMenu } from "../analyticslegacy/components/AnalyticsExportMenu";
import { AnalyticsMobileSectionSelect } from "../analyticslegacy/components/AnalyticsMobileSectionSelect";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

// Layout shell. State lives in useAnalyticsLegacy; each group of mutually
// exclusive `activeSection` blocks is its own panel component.
export default function Analytics() {
  const { t } = useModuleTranslation(analyticsCatalog);
  const analytics = useAnalyticsLegacy();
  const { activeSection, periodFilter, setActiveSection, setPeriodFilter, sidebarGroups } = analytics;

  return (
    <div className="flex flex-col h-full md:flex-row">
      {/* ── Mobile section selector (shown only on small screens) ── */}
      <AnalyticsMobileSectionSelect
        activeSection={activeSection}
        setActiveSection={setActiveSection}
        sidebarGroups={sidebarGroups}
      />

      {/* ── Desktop left nav (hidden on mobile) ── */}
      <nav
        className="hidden md:block w-56 shrink-0 border-e bg-card p-3 space-y-5 overflow-y-auto"
        data-testid="tabs-analytics"
      >
        {sidebarGroups.map((group) => (
          <div key={group.label}>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2.5 mb-1.5">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => setActiveSection(item.key)}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center gap-2 w-full rounded-md px-2.5 py-2 text-start text-sm transition-colors ${isActive ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                    data-testid={`tab-${item.key}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="flex-1 overflow-y-auto space-y-4 pt-3 md:space-y-6 md:p-6">
        <PageHeader title={t("analytics.analytics")} subtitle={t("analytics.comprehensiveFinancialAnalysis")}>
          {activeSection !== "containers" && activeSection !== "suppliers" && (
            <ReportPeriodFilter
              jumpMode="day"
              scopeKey={activeSection}
              value={periodFilter}
              onChange={setPeriodFilter}
              data-testid="analytics-period-filter"
            />
          )}
          <AnalyticsExportMenu analytics={analytics} />
        </PageHeader>

        <BalanceSectionsPanel analytics={analytics} />
        {activeSection === "suppliers" && <SupplierBalancesPanel analytics={analytics} />}
        <ExpenseSectionsPanel analytics={analytics} />
        <SalesSectionPanel analytics={analytics} />
        <ContainersSectionPanel analytics={analytics} />
      </div>
    </div>
  );
}
