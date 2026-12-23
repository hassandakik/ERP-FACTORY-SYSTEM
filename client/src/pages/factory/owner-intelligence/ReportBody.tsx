import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { IntelligenceReport, OwnerDashboardReport } from "@shared/factoryIntelligence/report";
import type { IntelligencePreferences } from "@shared/factoryIntelligence/requests";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { type Drill, drillFrom } from "./DrillSheet";
import { type PanelInfo, panelId, toggled, visiblePanels } from "./panels";
import { ReportChartView } from "./ReportChartView";
import { ReportKpis } from "./ReportKpis";
import { AlertList } from "./ReportNotices";
import { type ColumnChoice, ReportTableView, type RowAction } from "./ReportTableView";

export function panelsOf(report: IntelligenceReport): PanelInfo[] {
  return [
    ...report.kpis.map((kpi) => ({ id: panelId("kpi", kpi.id), group: "kpi" as const, title: kpi.label })),
    ...report.charts.map((chart) => ({ id: panelId("chart", chart.id), group: "chart" as const, title: chart.title })),
    ...report.tables.map((table) => ({ id: panelId("table", table.id), group: "table" as const, title: table.title })),
  ];
}

/** The parts of the report the reader left visible, in their order; exports use the same list. */
export function shownParts(report: IntelligenceReport, preferences: IntelligencePreferences) {
  return {
    kpis: visiblePanels(report.kpis, "kpi", (kpi) => kpi.id, preferences),
    charts: visiblePanels(report.charts, "chart", (chart) => chart.id, preferences),
    tables: visiblePanels(report.tables, "table", (table) => table.id, preferences),
  };
}

type SectionProps = {
  id: string;
  title: string;
  description?: string;
  preferences: IntelligencePreferences;
  onSave: (change: Partial<IntelligencePreferences>) => void;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
};

function CollapsibleSection({
  id,
  title,
  description,
  preferences,
  onSave,
  actions,
  className,
  children,
}: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const collapsed = preferences.collapsed.includes(id);
  return (
    <SectionCard
      title={title}
      description={description}
      className={cn("min-w-0", className)}
      contentClassName={cn("min-w-0", collapsed && "hidden print:block")}
      data-testid={`section-${id}`}
      actions={
        <span className="flex items-center gap-2 print:hidden">
          {!collapsed && actions}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-expanded={!collapsed}
            aria-label={
              collapsed
                ? t("factory.ownerIntelligence.expandTitle", { title })
                : t("factory.ownerIntelligence.collapseTitle", { title })
            }
            onClick={() => onSave({ collapsed: toggled(preferences.collapsed, id, !collapsed) })}
          >
            <ChevronDown
              className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", collapsed && "-rotate-90")}
              aria-hidden="true"
            />
          </Button>
        </span>
      }
    >
      {collapsed ? null : children}
    </SectionCard>
  );
}

type Props = {
  report: IntelligenceReport;
  preferences: IntelligencePreferences;
  onSave: SectionProps["onSave"];
  onDrill: (drill: Drill) => void;
  choice: ColumnChoice;
  rowActions?: Partial<Record<string, RowAction>>;
};

export function ReportBody({ report, preferences, onSave, onDrill, choice, rowActions = {} }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { kpis, charts, tables } = shownParts(report, preferences);
  const alerts = report.feature === "owner-dashboard" ? (report as OwnerDashboardReport).alerts : null;
  const section = { preferences, onSave };
  return (
    <div className="space-y-4">
      {kpis.length > 0 && <ReportKpis kpis={kpis} onOpen={(kpi) => onDrill({ kind: "kpi", kpi })} />}
      {alerts && (
        <CollapsibleSection
          id="alerts"
          title={t("factory.ownerIntelligence.alertsCount", { count: alerts.length })}
          {...section}
        >
          <AlertList alerts={alerts} />
        </CollapsibleSection>
      )}
      {charts.length > 0 && (
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          {charts.map((chart) => (
            <CollapsibleSection
              key={chart.id}
              id={panelId("chart", chart.id)}
              title={chart.title}
              className={cn(
                (charts.length === 1 || preferences.wide.includes(panelId("chart", chart.id))) && "lg:col-span-2"
              )}
              {...section}
            >
              <ReportChartView chart={chart} />
            </CollapsibleSection>
          ))}
        </div>
      )}
      {tables.map((table) => (
        <CollapsibleSection
          key={table.id}
          id={panelId("table", table.id)}
          title={table.title}
          description={table.note}
          actions={choice.options(table.id, table.columns)}
          {...section}
        >
          <ReportTableView
            table={table}
            scope={`${report.feature}:${report.period.from ?? ""}:${report.period.to}`}
            visible={choice.visible(table.id, table.columns)}
            onRow={(row, target) => onDrill(drillFrom(table, row, target))}
            action={rowActions[table.id]}
          />
        </CollapsibleSection>
      ))}
    </div>
  );
}
