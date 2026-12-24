import { useState, type ReactNode } from "react";
import { intelligenceFeature, type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { IntelligenceReport, ReportWarning } from "@shared/factoryIntelligence/report";
import { PageHeader } from "@/components/PageHeader";
import { PageShell } from "@/components/ui/page-shell";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { CustomizeSheet } from "./CustomizeSheet";
import { type Drill, DrillSheet } from "./DrillSheet";
import { ExportMenu } from "./ExportMenu";
import { PeriodControl } from "./PeriodControl";
import { panelsOf, ReportBody, shownParts } from "./ReportBody";
import { ReportWarnings } from "./ReportNotices";
import { type RowAction, useColumnChoice } from "./ReportTableView";
import { ReportToolbar } from "./ReportToolbar";
import { usePreferences } from "./usePreferences";
import { errorText, periodParams, type QueryParams, type ReportPeriod, useReport } from "./useReport";

export interface FeatureView<Report extends IntelligenceReport = IntelligenceReport> {
  report: Report;
  /** Calculates again after shared data was saved. */
  onReload: () => void;
}

/** What one feature adds to the shared page. */
export interface FeatureParts<Report extends IntelligenceReport> {
  /** Shown between the notices and the figures. */
  controls?: ReactNode;
  /** Shown after the figures: inputs that try something out. */
  tools?: ReactNode;
  /** Shown after the report: entry forms used now and then. */
  forms?: ReactNode;
  /** Replaces the report on screen and in exports, for example with simulated figures. */
  shown?: Report;
  rowActions?: Partial<Record<string, RowAction>>;
}

type Props<Report extends IntelligenceReport> = {
  feature: IntelligenceFeatureKey;
  /** Extra report parameters, for example a price basis or planning choices. */
  params?: QueryParams;
  /** Hold the first request until the page knows its own choices. */
  enabled?: boolean;
  onResetFilters?: () => void;
  children?(view: FeatureView<Report>): FeatureParts<Report>;
};

type LoadProps = {
  state: Pick<ReturnType<typeof useReport>, "report" | "stale" | "error" | "loading">;
  onRetry: () => void;
};

/** What the reader is told while figures are being fetched, or when they could not be. */
function LoadNotices({ state, onRetry }: LoadProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  if (state.error)
    return (
      <ErrorState
        title={
          state.report
            ? t("factory.ownerIntelligence.theLatestFiguresCouldNotBeLoaded")
            : t("factory.ownerIntelligence.theReportCouldNotBeLoaded")
        }
        description={errorText(state.error)}
        actionLabel={t("factory.ownerIntelligence.tryAgain")}
        onAction={onRetry}
      />
    );
  return (
    <>
      {state.stale && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("factory.ownerIntelligence.updatingTheseAreTheEarlierFigures")}
        </p>
      )}
      {state.loading && (
        <LoadingState
          title={t("factory.ownerIntelligence.calculating")}
          description={t("factory.ownerIntelligence.addingUpThePeriod")}
        />
      )}
    </>
  );
}

export function IntelligencePage<Report extends IntelligenceReport>({
  feature,
  params = {},
  enabled = true,
  onResetFilters,
  children,
}: Props<Report>) {
  const { label, description } = intelligenceFeature(feature);
  const { preferences, ready, save } = usePreferences(feature);
  const [chosen, setChosen] = useState<ReportPeriod | null>(null);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [customizing, setCustomizing] = useState(false);
  const [resets, setResets] = useState(0);
  const choice = useColumnChoice(feature);
  const period = chosen ?? { name: preferences.period };
  const request = { ...periodParams(period), ...params };
  const state = useReport<Report>(feature, request, preferences.refreshSeconds, enabled && ready);
  const { report: loaded } = state;
  const onReload = () => void state.refresh();
  const parts = loaded ? children?.({ report: loaded, onReload }) : undefined;
  const shown = parts?.shown ?? loaded;
  return (
    <PageShell>
      <PageHeader title={label} subtitle={description} />
      <ReportToolbar
        compact={feature === "expected-actual"}
        report={loaded}
        busy={state.busy}
        refreshSeconds={preferences.refreshSeconds}
        onRefreshSeconds={(seconds) => void save({ refreshSeconds: seconds as typeof preferences.refreshSeconds })}
        onRefresh={onReload}
        onCustomize={() => setCustomizing(true)}
        onReset={() => {
          setChosen(null);
          setResets(resets + 1);
          onResetFilters?.();
        }}
        period={<PeriodControl period={period} shown={loaded?.period} scopeKey={feature} onChange={setChosen} />}
        exports={shown && <PageExport report={shown} preferences={preferences} choice={choice} />}
      />
      <LoadNotices state={state} onRetry={onReload} />
      {shown && (
        <Loaded
          key={resets}
          report={shown}
          parts={parts ?? {}}
          onReload={onReload}
          state={{ preferences, save, choice, drill, setDrill, customizing, setCustomizing, request }}
        />
      )}
    </PageShell>
  );
}

type LoadedState = {
  preferences: ReturnType<typeof usePreferences>["preferences"];
  save: ReturnType<typeof usePreferences>["save"];
  choice: ReturnType<typeof useColumnChoice>;
  drill: Drill | null;
  setDrill: (drill: Drill | null) => void;
  customizing: boolean;
  setCustomizing: (open: boolean) => void;
  request: QueryParams;
};

/** Exports what the reader sees: visible parts, their order and the chosen columns. */
function PageExport({
  report,
  preferences,
  choice,
}: { report: IntelligenceReport } & Pick<LoadedState, "preferences" | "choice">) {
  const { kpis, tables } = shownParts(report, preferences);
  const exported = tables.map((table) => ({ ...table, columns: choice.visible(table.id, table.columns) }));
  return <ExportMenu report={report} kpis={kpis} tables={exported} />;
}

const isCritical = ({ severity }: ReportWarning) => severity === "critical";

type LoadedProps = {
  report: IntelligenceReport;
  parts: Omit<FeatureParts<IntelligenceReport>, "shown">;
  onReload: () => void;
  state: LoadedState;
};

function Loaded({ report, parts, onReload, state }: LoadedProps) {
  const { preferences, save, choice, drill, setDrill, customizing, setCustomizing, request } = state;
  return (
    <>
      <ReportWarnings warnings={report.warnings.filter(isCritical)} />
      {parts.controls}
      <ReportBody
        report={report}
        preferences={preferences}
        onSave={(change) => void save(change)}
        onDrill={setDrill}
        choice={choice}
        rowActions={parts.rowActions}
        onReload={onReload}
        tools={parts.tools}
      />
      <ReportWarnings
        warnings={report.warnings.filter(
          // The expense card above says it already.
          (warning) =>
            !isCritical(warning) &&
            !(report.feature === "expected-actual" && warning.code === "typical_target") &&
            !(report.setup && warning.code === "missing_costs")
        )}
      />
      {parts.forms}
      <DrillSheet drill={drill} report={report} params={request} choice={choice} onChange={setDrill} />
      <CustomizeSheet
        open={customizing}
        onOpenChange={setCustomizing}
        panels={panelsOf(report)}
        preferences={preferences}
        onSave={(change) => void save(change)}
      />
    </>
  );
}
