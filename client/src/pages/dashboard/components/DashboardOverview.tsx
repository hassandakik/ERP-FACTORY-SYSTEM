import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import { SURFACE_CLASS } from "@/components/pageLook";
import { Skeleton } from "@/components/ui/skeleton";
import { useCompany } from "@/contexts/CompanyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
import { cn } from "@/lib/utils";
import type { useDashboard } from "../useDashboard";

type DashboardProps = { dashboard: ReturnType<typeof useDashboard> };

const FOCUS = "rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

/** Where the business stands: net position first, what it is made of, then income and the import cycle. */
export function DashboardOverview({ dashboard }: DashboardProps) {
  return (
    <section className={cn("grid lg:grid-cols-[minmax(0,1fr)_20rem]", SURFACE_CLASS)}>
      <div className="min-w-0 space-y-6 p-5 sm:p-7">
        <NetPosition dashboard={dashboard} />
        <PositionMakeup dashboard={dashboard} />
      </div>
      <div className="flex flex-col justify-center gap-6 border-t border-border/60 bg-muted/30 p-5 sm:p-7 lg:border-s lg:border-t-0">
        {!dashboard.isFactoryMode && <IncomeFigure dashboard={dashboard} />}
        <ImportCycleFigure dashboard={dashboard} />
      </div>
    </section>
  );
}

function NetPosition({ dashboard }: DashboardProps) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { profitData, isLoading, isError, formatAmount, modePrefix, setLocation } = dashboard;
  const known = !isLoading && !isError && profitData ? profitData : null;
  const path = modePrefix === "" || dashboard.appMode === "properties" ? "net-position-details" : "net-position";
  return (
    <button
      type="button"
      className={cn("block max-w-full text-start", FOCUS)}
      onClick={() => setLocation(`${dashboard.appMode === "properties" ? "/properties" : modePrefix}/${path}`)}
      data-testid="kpi-net-position"
    >
      <span className="flex items-center gap-1 text-sm text-muted-foreground">
        {t("dashboard.netPosition")}
        <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
        {isLoading ? (
          <Skeleton className="h-11 w-44" />
        ) : (
          <span className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
            {known ? formatAmount(known.netPosition) : t("dashboard.unavailable")}
          </span>
        )}
        <PositionBadge
          value={known?.netPosition}
          text={
            isError
              ? t("dashboard.financialSummaryIncomplete")
              : profitData?.netPositionLabel || t("dashboard.whatWeHaveMinusOwe")
          }
        />
      </span>
    </button>
  );
}

function PositionBadge({ value, text }: { value: number | undefined; text: string }) {
  const tone =
    value === undefined
      ? "bg-muted text-muted-foreground"
      : value >= 0
        ? "bg-success-soft text-success-soft-foreground"
        : "bg-destructive-soft text-destructive-soft-foreground";
  return <span className={cn("rounded-full px-3 py-1 text-sm font-medium", tone)}>{text}</span>;
}

/** The sum behind the net position, with assets and liabilities drawn against each other. */
function PositionMakeup({ dashboard }: DashboardProps) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const { selectedCompany } = useCompany();
  const { profitData, formatAmount } = dashboard;
  if (dashboard.isLoading || dashboard.isError || !profitData) return null;
  const assets = profitData.forUsTotal ?? 0;
  const liabilities = profitData.onUsTotal ?? 0;
  const total = assets + liabilities;
  const assetsPct = total > 0 ? Math.round((assets / total) * 100) : 50;
  const subtractsExpenses = !dashboard.isFactoryMode && !showsErpPositionComparison(selectedCompany);
  return (
    <div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{tNode("dashboard.assets", { assetsPct })}</span>
        <span>{tNode("dashboard.liabilities", { value: 100 - assetsPct })}</span>
      </div>
      <div className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        <div className="bg-success" style={{ width: `${assetsPct}%` }} />
        <div className="flex-1 bg-destructive/70 dark:bg-destructive-soft-foreground/70" />
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
        <Part dot="bg-success" label={t("dashboard.assetsLabel")} value={formatAmount(assets)} />
        <Part
          dot="bg-destructive/70 dark:bg-destructive-soft-foreground/70"
          label={t("dashboard.liabilitiesLabel")}
          value={formatAmount(liabilities)}
        />
        {subtractsExpenses && (
          <Part dot="bg-warning" label={t("dashboard.expenses")} value={formatAmount(profitData.expensesTotal ?? 0)} />
        )}
      </dl>
    </div>
  );
}

function Part({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className={cn("h-2 w-2 rounded-full", dot)} aria-hidden="true" />
        {label}
      </dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function IncomeFigure({ dashboard }: DashboardProps) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { incomeStatus, profitData, formatAmount, setLocation } = dashboard;
  const ready = incomeStatus === "ready" && profitData;
  return (
    <SideFigure
      label={t("dashboard.totalIncome")}
      value={ready ? formatAmount(profitData.totalIncome) : t("dashboard.unavailable")}
      loading={incomeStatus === "loading"}
      note={t("dashboard.allIncomeAccountsCombined")}
      onClick={() =>
        setLocation(dashboard.appMode === "properties" ? "/properties/net-position-details" : "/sales-report")
      }
      testId="kpi-total-income"
    />
  );
}

function ImportCycleFigure({ dashboard }: DashboardProps) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { importCycleIsError, importCycleIsLoading, setImportCycleExpanded } = dashboard;
  const ready = !importCycleIsError && !importCycleIsLoading;
  return (
    <SideFigure
      label={t("dashboard.importCycleBalance")}
      value={importCycleIsError ? t("dashboard.unavailable") : dashboard.formatAmount(0)}
      loading={importCycleIsLoading}
      note={
        importCycleIsError ? t("dashboard.couldNotLoadCycle") : ready && t("dashboard.balancedTemporaryDisplayClick")
      }
      onClick={ready ? () => setImportCycleExpanded((open) => !open) : undefined}
      testId="kpi-import-cycle-balance"
    />
  );
}

function SideFigure(props: {
  label: string;
  value: string;
  loading: boolean;
  note: ReactNode;
  onClick?: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      className={cn("group block w-full text-start", FOCUS)}
      disabled={!props.onClick}
      onClick={props.onClick}
      data-testid={props.testId}
    >
      <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        {props.label}
        {props.onClick && (
          <ChevronRight
            className="h-4 w-4 transition-colors group-hover:text-primary rtl:-scale-x-100"
            aria-hidden="true"
          />
        )}
      </span>
      {props.loading ? (
        <Skeleton className="mt-1 h-8 w-32" />
      ) : (
        <span className="mt-0.5 block">
          <span className="text-2xl font-semibold tracking-tight tabular-nums">{props.value}</span>
        </span>
      )}
      <span className="mt-1 block text-xs text-muted-foreground">{props.note}</span>
    </button>
  );
}
