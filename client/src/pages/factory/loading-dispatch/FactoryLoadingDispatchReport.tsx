import { PlainPageTitle } from "@/components/PlainPageTitle";
import { renderCode } from "@/components/CodeLabel";
import { ErrorText } from "@/components/error-help/ErrorText";
import type { Report } from "./useFactoryLoadingDispatchReportStateTypes";
import { AlertTriangle, Loader2, ShieldCheck, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FactoryLoadingDispatchReportSection,
  FactoryLoadingDispatchReportPrintStyles,
  tripNumber,
  useFactoryLoadingDispatchReportState,
} from "./useFactoryLoadingDispatchReportState";
import { FactoryLoadingDispatchArticleComparison } from "./FactoryLoadingDispatchArticleComparison";
import { FactoryLoadingDispatchBaleManifest } from "./FactoryLoadingDispatchBaleManifest";
import { DataTable } from "@/components/ui/data-table";
import {
  FactoryDispatchReportDiscrepancies,
  FactoryDispatchReportTripOverview,
} from "./FactoryDispatchReportSummaryTables";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

export default function FactoryLoadingDispatchReport() {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const {
    back,
    closureValid,
    dispatchId,
    downloadExcel,
    downloading,
    formatDisplayDateTime,
    lines,
    navigate,
    orderId,
    query,
    recordLabel,
    reportScope,
    report,
    valid,
  } = useFactoryLoadingDispatchReportState();

  if (!valid || !closureValid) {
    return <div className="p-6 text-destructive">{t("factory-loading.invalidLoadingTruckOr")}</div>;
  }
  const renderTruck = (
    activeReport: NonNullable<ReturnType<typeof useFactoryLoadingDispatchReportState>["report"]>
  ) => (
    <header className="dispatch-print-block space-y-3 border-b border-border pb-4">
      <div className="flex flex-wrap justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-blue-600 p-3 text-white dispatch-print-hide">
            <Truck className="h-6 w-6" />
          </div>
          <div>
            <PlainPageTitle className="sm:text-2xl">
              {tNode("factory-loading.factoryDispatch", {
                value: activeReport.trip ? t("factory-loading.manifest") : t("factory-loading.reconciliation"),
              })}
            </PlainPageTitle>
            <p className="mt-1 text-sm font-semibold">
              {tNode("factory-loading.container", {
                recordLabel,
                containerNumberSnapshot:
                  activeReport.trip?.containerNumberSnapshot || activeReport.loading.containerNumber || "—",
              })}
            </p>
            <p className="text-xs text-muted-foreground">{activeReport.loading.companyName}</p>
          </div>
        </div>
        <FrozenClosureRecordSection activeReport={activeReport} formatDisplayDateTime={formatDisplayDateTime} />
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
        {dispatchReportDetails(activeReport, formatDisplayDateTime).map(([label, value]) => (
          <div key={label} className="min-w-0">
            <p className="font-medium text-muted-foreground">{label}</p>
            <p className="break-words font-semibold">{value}</p>
          </div>
        ))}
      </div>
      {activeReport.trip?.notes && (
        <p className="whitespace-pre-wrap rounded-lg bg-muted p-2 text-xs dark:bg-[hsl(var(--factory-hue)_52%_11%)]">
          <strong>{t("factory-loading.tripNotes")}</strong> {activeReport.trip.notes}
        </p>
      )}
    </header>
  );
  return (
    <div
      className="h-full min-w-0 overflow-y-auto bg-slate-50/90 p-3 pb-12 dark:bg-[hsl(var(--factory-hue)_56%_7%)] sm:p-5 lg:p-7"
      data-testid="factory-dispatch-print-report"
    >
      <FactoryLoadingDispatchReportPrintStyles />
      <div className="mx-auto max-w-[1450px] space-y-4">
        <FactoryLoadingDispatchReportSection
          back={back}
          dispatchId={dispatchId}
          downloadExcel={downloadExcel}
          downloading={downloading}
          navigate={navigate}
          query={query}
          report={report}
        />
        {query.isLoading && (
          <div className="flex items-center gap-2 rounded-xl border bg-background p-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingReportAndVerified")}
          </div>
        )}
        {query.isError && <UnableToLoadDispatchSection query={query} />}
        {report && (
          <article
            id="factory-dispatch-paper"
            className="space-y-5 rounded-2xl border bg-white p-4 text-foreground shadow-sm dark:border-slate-700 dark:bg-[hsl(var(--factory-hue)_53%_13%)] sm:p-6"
          >
            {renderTruck(report)}
            {report.notices.length > 0 && <AlertTriangleSection report={report} />}
            <div className="dispatch-print-block grid grid-cols-2 gap-2 min-[400px]:grid-cols-3 md:grid-cols-6">
              {lines.map(([label, value]) => (
                <div key={label} className="rounded-xl border border-border p-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
                  <p className="mt-1 font-mono text-lg font-bold">{value}</p>
                </div>
              ))}
            </div>
            {report.closure?.approvedWithDiscrepancies && (
              <div className="dispatch-print-block rounded-lg border border-warning-soft-border p-3 text-xs">
                <p className="font-bold">{t("factory-loading.supervisorApprovedDiscrepancie")}</p>
                <p className="mt-1 whitespace-pre-wrap">{report.closure.discrepancyReason}</p>
                <p className="mt-1">
                  {tNode("factory-loading.approvedBy", {
                    closedByUsername: report.closure.closedByUsername,
                    closedAt: formatDisplayDateTime(report.closure.closedAt),
                  })}
                </p>
              </div>
            )}

            <FactoryDispatchReportTripOverview report={report} routeScope={reportScope} />

            <FactoryLoadingDispatchArticleComparison report={report} routeScope={reportScope} />

            <FactoryLoadingDispatchBaleManifest
              report={report}
              routeScope={reportScope}
              formatDisplayDateTime={formatDisplayDateTime}
            />

            <FactoryDispatchReportDiscrepancies report={report} routeScope={reportScope} />

            <section className="dispatch-print-section space-y-2">
              <h2 className="text-sm font-bold">{t("factory-loading.recentActivity")}</h2>
              <p className="text-[11px] text-muted-foreground">{t("factory-loading.theExcelExportIncludes")}</p>
              {report.audit.length > 0 ? (
                <div className="dispatch-print-table overflow-x-auto rounded-lg border dark:border-slate-700">
                  <DataTable
                    columns={[
                      { id: "event", header: t("factory-loading.event"), cell: (a) => renderCode(a.eventType) },
                      { id: "operator", header: t("factory-loading.operator"), cell: (a) => a.actorUsername },
                      {
                        id: "date",
                        header: t("factory-loading.date"),
                        cell: (a) => formatDisplayDateTime(a.createdAt),
                      },
                    ]}
                    rows={report.audit.slice(0, 40)}
                    rowKey={(a) => a.id}
                    rowProps={() => ({ className: "dark:border-slate-700" })}
                    minimumWidth="500px"
                    mobileLayout="scroll"
                    wrapperClassName="rounded-none border-0"
                  />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">{t("factory-loading.noAuditEventsRecorded")}</p>
              )}
            </section>

            <footer className="dispatch-print-block flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px] text-muted-foreground dark:border-slate-700">
              <p className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 dispatch-print-hide" />{" "}
                {t("factory-loading.dispatchVerificationOnlyNo")}
              </p>
              <p>
                {tNode("factory-loading.order2", {
                  orderId,
                  recordLabel,
                  value:
                    report.source === "CLOSURE" ? t("factory-loading.historicalClosure") : t("factory-loading.live"),
                })}
              </p>
            </footer>
          </article>
        )}
      </div>
    </div>
  );
}

function dispatchReportDetails(report: Report, formatDisplayDateTime: (date: Date | string) => string) {
  return [
    [factoryLoadingText("factory-loading.customer"), report.loading.customerName || "—"],
    [factoryLoadingText("factory-loading.proforma"), report.loading.proformaName || "—"],
    [factoryLoadingText("factory-loading.loadingOrder"), "#" + report.loading.orderId],
    [factoryLoadingText("factory-loading.loadingStatus"), report.loading.status],
    [
      factoryLoadingText("factory-loading.tripNumber"),
      report.trip ? tripNumber(report.trip.dispatchNumber) : factoryLoadingText("factory-loading.allTrips"),
    ],
    [
      factoryLoadingText("factory-loading.tripStatus2"),
      report.trip?.status || factoryLoadingText("factory-loading.multipleTrips"),
    ],
    [factoryLoadingText("factory-loading.openedBy"), report.trip?.createdByUsername || "—"],
    [
      factoryLoadingText("factory-loading.openedAt"),
      report.trip?.createdAt ? formatDisplayDateTime(report.trip.createdAt) : "—",
    ],
    [
      factoryLoadingText("factory-loading.closedBy"),
      report.closure?.closedByUsername || report.trip?.closedByUsername || "—",
    ],
    [
      factoryLoadingText("factory-loading.closedAt"),
      report.closure?.closedAt ? formatDisplayDateTime(report.closure.closedAt) : "—",
    ],
  ] as const;
}

function UnableToLoadDispatchSection({
  query,
}: {
  query: ReturnType<typeof useFactoryLoadingDispatchReportState>["query"];
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <ErrorText className="rounded-xl border border-destructive-soft-border bg-destructive-soft p-4 text-sm text-destructive-soft-foreground">
      {query.error instanceof Error ? query.error.message : t("factory-loading.unableToLoadDispatch")}
      <Button size="sm" variant="outline" className="ms-2" onClick={() => void query.refetch()}>
        {t("factory-loading.retry")}
      </Button>
    </ErrorText>
  );
}

function FrozenClosureRecordSection({
  activeReport,
  formatDisplayDateTime,
}: {
  activeReport: NonNullable<ReturnType<typeof useFactoryLoadingDispatchReportState>["report"]>;
  formatDisplayDateTime: ReturnType<typeof useFactoryLoadingDispatchReportState>["formatDisplayDateTime"];
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="text-end text-xs">
      <p className="font-semibold">
        {activeReport.source === "CLOSURE"
          ? t("factory-loading.frozenClosureRecord")
          : t("factory-loading.liveVerification")}
      </p>
      <p>{tNode("factory-loading.generated2", { generatedAt: formatDisplayDateTime(activeReport.generatedAt) })}</p>
      {activeReport.closure && (
        <p>{tNode("factory-loading.closureRevision", { revision: activeReport.closure.revision })}</p>
      )}
    </div>
  );
}

function AlertTriangleSection({
  report,
}: {
  report: NonNullable<ReturnType<typeof useFactoryLoadingDispatchReportState>["report"]>;
}) {
  return (
    <div className="space-y-1 rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
      {report.notices.map((n, i) => (
        <p key={i} className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 dispatch-print-hide" /> {n}
        </p>
      ))}
    </div>
  );
}
