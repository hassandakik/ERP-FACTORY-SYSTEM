import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { cn } from "@/lib/utils";

import { useAnalyticsLegacy } from "../analyticslegacy/useAnalyticsLegacy";
import { AnalyticsFigures } from "../analyticslegacy/components/AnalyticsFigures";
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
    <div className="space-y-4 pt-3 md:p-6">
      <QuietPageHeader title={t("analytics.analytics")} subtitle={t("analytics.balancesExpensesSales")}>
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
      </QuietPageHeader>

      <AnalyticsFigures analytics={analytics} />

      {/* ── Mobile section selector (shown only on small screens) ── */}
      <AnalyticsMobileSectionSelect
        activeSection={activeSection}
        setActiveSection={setActiveSection}
        sidebarGroups={sidebarGroups}
      />

      <div className="flex items-start gap-4">
        {/* ── Desktop sections (hidden on mobile) ── */}
        <nav className={cn(SURFACE_CLASS, "hidden w-56 shrink-0 py-3 md:block")} data-testid="tabs-analytics">
          {sidebarGroups.map((group) => (
            <div key={group.label} className="mb-2 last:mb-0">
              <p className="px-4 py-1 text-xs font-semibold text-primary">{group.label}</p>
              {group.items.map((item) => {
                const isActive = activeSection === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setActiveSection(item.key)}
                    className={cn(
                      "block w-full truncate border-s-4 px-3 py-2 text-start text-sm transition-colors",
                      isActive ? "border-s-primary bg-primary/10 font-semibold" : "border-s-transparent hover-elevate"
                    )}
                    data-testid={`tab-${item.key}`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className={cn("min-w-0 flex-1 space-y-4", BLUE_HEAD_CLASS)}>
          <BalanceSectionsPanel analytics={analytics} />
          {activeSection === "suppliers" && <SupplierBalancesPanel analytics={analytics} />}
          <ExpenseSectionsPanel analytics={analytics} />
          <SalesSectionPanel analytics={analytics} />
          <ContainersSectionPanel analytics={analytics} />
        </div>
      </div>
    </div>
  );
}
