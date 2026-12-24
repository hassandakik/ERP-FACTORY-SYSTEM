import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type {
  IntelligenceReport,
  OwnerDashboardReport,
  ReportChart,
  ReportTable,
} from "@shared/factoryIntelligence/report";
import type { IntelligencePreferences } from "@shared/factoryIntelligence/requests";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { type Drill, drillFrom } from "./DrillSheet";
import { type PanelInfo, panelId, toggled, visiblePanels } from "./panels";
import { ExpenseSetup } from "./ExpenseSetup";
import { ReportChartView } from "./ReportChartView";
import { ReportHeadline } from "./ReportHeadline";
import { ReportKpis } from "./ReportKpis";
import { ReportTables } from "./ReportTables";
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
      contentClassName={cn("min-w-0 sm:pt-0", collapsed && "hidden print:block")}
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
  onReload: () => void;
  /** Inputs that try something out; they follow the figures they change. */
  tools?: ReactNode;
  choice: ColumnChoice;
  rowActions?: Partial<Record<string, RowAction>>;
};

type Section = Pick<SectionProps, "preferences" | "onSave">;

function ChartGrid({ charts, section }: { charts: readonly ReportChart[]; section: Section }) {
  // An odd chart would leave a hole, so the first one takes the full width.
  const widest = charts.length % 2 === 1 ? charts[0].id : undefined;
  const { wide } = section.preferences;
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      {charts.map((chart) => (
        <CollapsibleSection
          key={chart.id}
          id={panelId("chart", chart.id)}
          title={chart.title}
          className={cn((chart.id === widest || wide.includes(panelId("chart", chart.id))) && "lg:col-span-2")}
          {...section}
        >
          <ReportChartView chart={chart} />
        </CollapsibleSection>
      ))}
    </div>
  );
}

type TableAreaProps = Pick<Props, "report" | "choice" | "onDrill"> &
  Required<Pick<Props, "rowActions">> & { tables: readonly ReportTable[]; section: Section };

function TableArea({ report, tables, section, choice, rowActions, onDrill }: TableAreaProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const scope = `${report.feature}:${report.period.from ?? ""}:${report.period.to}`;
  return (
    <>
      {tables.length > 1 && (
        <ReportTables tables={tables} scope={scope} choice={choice} rowActions={rowActions} onDrill={onDrill} />
      )}
      {(tables.length === 1 ? tables : []).map((table) => (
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
            scope={scope}
            visible={choice.visible(table.id, table.columns)}
            onRow={(row, target) => onDrill(drillFrom(table, row, target))}
            action={rowActions[table.id]}
          />
        </CollapsibleSection>
      ))}
      {report.feature !== "expected-actual" && !!report.notRecorded?.length && (
        <p className="text-sm text-muted-foreground" data-testid="not-recorded">
          {t("factory.ownerIntelligence.notShownBecauseNothingIsRecorded", { names: report.notRecorded.join(", ") })}
        </p>
      )}
    </>
  );
}

export function ReportBody({ report, preferences, onSave, onDrill, onReload, tools, choice, rowActions = {} }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { kpis, charts, tables } = shownParts(report, preferences);
  const alerts = report.feature === "owner-dashboard" ? (report as OwnerDashboardReport).alerts : null;
  const section = { preferences, onSave };
  return (
    <div className="space-y-4">
      {report.headline && <ReportHeadline headline={report.headline} />}
      {report.setup === "expenses" && <ExpenseSetup onSaved={onReload} />}
      {kpis.length > 0 && (
        <ReportKpis kpis={kpis} comparison={report.period.comparison} onOpen={(kpi) => onDrill({ kind: "kpi", kpi })} />
      )}
      {tools}
      {alerts && (
        <CollapsibleSection
          id="alerts"
          title={t("factory.ownerIntelligence.alertsCount", { count: alerts.length })}
          {...section}
        >
          <AlertList alerts={alerts} />
        </CollapsibleSection>
      )}
      {charts.length > 0 && <ChartGrid charts={charts} section={section} />}
      <TableArea
        report={report}
        tables={tables}
        section={section}
        choice={choice}
        rowActions={rowActions}
        onDrill={onDrill}
      />
    </div>
  );
}
