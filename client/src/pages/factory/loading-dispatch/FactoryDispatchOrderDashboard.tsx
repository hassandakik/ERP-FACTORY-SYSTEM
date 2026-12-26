import { ErrorText } from "@/components/error-help/ErrorText";
import { AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { PillTabButton, TabsList } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { Props } from "./FactoryDispatchOrderDashboardTypes";
import { useFactoryDispatchOrderDashboardState } from "./useFactoryDispatchOrderDashboardState";
import { DispatchDashboardHistoryPanel } from "./DispatchDashboardHistoryPanel";
import { DispatchDashboardTripRows } from "./DispatchDashboardTripRows";
import { DispatchDashboardHeader } from "./DispatchDashboardHeader";

import { DispatchDashboardCharges } from "./DispatchDashboardCharges";
import { DispatchDashboardPoFiles } from "./DispatchDashboardPoFiles";
import { DispatchDashboardSummary } from "./DispatchDashboardSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage, factoryLoadingText } from "@/i18n/catalog/factory-loading";
export default function FactoryDispatchOrderDashboard(props: Props) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const {
    date,
    expanded,
    exportOrderExcel,
    exportingExcel,
    filterTrip,
    filteredTrips,
    filterScope,
    gate,
    history,
    historyRows,
    info,
    label,
    onCompareAll,
    onOpenTrip,
    onPhysicalReport,
    orderId,
    search,
    section,
    sectionItems,
    setExpanded,
    setFilterTrip,
    setSearch,
    setSection,
    setSource,
    source,
    value,
  } = useFactoryDispatchOrderDashboardState(props);
  const canFilter = Boolean(value) && !info.isError && !info.isPlaceholderData;
  const renderGateError = () =>
    gate.isError ||
    (gate.data &&
      (!gate.data.reconciliation.ready || !gate.data.invoice.ready || gate.data.integrity?.passed === false));
  const renderAccountingAttentionRequired = () => (
    <div className="space-y-1">
      <p className="font-semibold">{t("factory-loading.accountingAttentionRequired")}</p>
      {gate.isError && <p>{t("factory-loading.automaticAccountingVerificatio")}</p>}
      {gate.data && (!gate.data.reconciliation.ready || !gate.data.invoice.ready) && (
        <p>{t("factory-loading.requiredDatabaseAccountingProt")}</p>
      )}
      {gate.data?.integrity && !gate.data.integrity.passed && (
        <details>
          <summary className="cursor-pointer font-medium">
            {gate.data.integrity.checks.filter((check) => check.state === "BLOCK").length}{" "}
            {t("factory-loading.accountingDiscrepancySDetected")}
          </summary>
          <div className="mt-2 max-h-48 space-y-1 overflow-auto">
            {gate.data.integrity.checks
              .filter((check) => check.state === "BLOCK")
              .map((check) => (
                <p key={check.code}>
                  {check.message}
                  {check.expected !== undefined
                    ? ` ${t("factory-loading.expected", { expected: String(check.expected) })}`
                    : ""}
                  {check.observed !== undefined
                    ? ` ${t("factory-loading.observed", { observed: String(check.observed) })}`
                    : ""}
                </p>
              ))}
          </div>
        </details>
      )}
    </div>
  );
  return (
    <Card
      className="overflow-hidden border-border bg-background shadow-sm dark:border-blue-500/20"
      data-testid="factory-dispatch-order-financial-dashboard"
    >
      <CardContent className="space-y-4 p-4 sm:p-5">
        <DispatchDashboardHeader
          exportOrderExcel={exportOrderExcel}
          exportingExcel={exportingExcel}
          info={info}
          onCompareAll={onCompareAll}
          onPhysicalReport={onPhysicalReport}
          orderId={orderId}
        />
        {info.isPending && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingOrderLevelFinancial")}
          </p>
        )}
        {info.isError && (
          <ErrorText className="rounded-lg border border-destructive-soft-border bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
            <AlertTriangle className="me-1.5 inline h-4 w-4" />
            {info.error instanceof Error ? info.error.message : t("factory-loading.unableToLoadOrder")}
          </ErrorText>
        )}
        {value && (
          <>
            <DispatchDashboardSummary value={value} label={label} />
            {/* Accounting integrity is checked automatically in the background.
              Healthy/pending checks are not a user task or an operational card. */}
            {renderGateError() && (
              <div
                className="rounded-xl border border-warning-soft-border bg-amber-50/70 p-3 text-xs text-warning-soft-foreground dark:bg-amber-950/20"
                data-testid="factory-dispatch-accounting-attention"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  {renderAccountingAttentionRequired()}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2 text-xs">
              <LoadedNowScannedEventsSection value={value} />
              <span className="font-medium">
                {tNode("factory-loading.erpPoFileS", { generatedPoFiles: value.summary.generatedPoFiles })}
              </span>
            </div>
            {value.notices.map((note) => (
              <p
                key={note}
                className="flex items-start gap-2 rounded-lg border border-warning-soft-border bg-amber-50/80 p-2.5 text-xs text-warning-soft-foreground dark:bg-amber-950/20"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-soft-foreground" />
                {note}
              </p>
            ))}
            {buildValueInvoice(value, date)}
            <TabsList className="pb-1" sticky={false} aria-label={t("factory-loading.dispatchOrderFinancialReports")}>
              {sectionItems.map((item) => (
                <PillTabButton
                  key={item.id}
                  selected={section === item.id}
                  onClick={() => setSection(item.id)}
                  data-testid={"dispatch-dashboard-tab-" + item.id.toLowerCase()}
                >
                  <item.icon className="h-4 w-4" />
                  {item.title}
                  {item.count !== undefined && <span className="opacity-75">({item.count})</span>}
                </PillTabButton>
              ))}
            </TabsList>
            {section === "TRIPS" && (
              <DispatchDashboardTripRows
                date={date}
                filteredTrips={filteredTrips}
                filterScope={filterScope}
                canFilter={canFilter}
                label={label}
                onOpenTrip={onOpenTrip}
                search={search}
                setSearch={setSearch}
              />
            )}
            {section === "CHARGES" && (
              <DispatchDashboardCharges
                value={value}
                label={label}
                filterScope={filterScope}
                canFilter={canFilter && value.schemaReady}
              />
            )}
            {section === "PO_FILES" && (
              <DispatchDashboardPoFiles
                value={value}
                date={date}
                onOpenTrip={onOpenTrip}
                filterScope={filterScope}
                canFilter={canFilter && value.schemaReady}
              />
            )}
            {section === "HISTORY" && (
              <DispatchDashboardHistoryPanel
                date={date}
                expanded={expanded}
                filterTrip={filterTrip}
                history={history}
                historyRows={historyRows}
                filterScope={filterScope}
                canFilter={canFilter}
                label={label}
                setExpanded={setExpanded}
                setFilterTrip={setFilterTrip}
                setSource={setSource}
                source={source}
                value={value}
              />
            )}
            <p className="flex items-start gap-1.5 border-t border-border pt-3 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              {t("factory-loading.readOnlyFinancialReporting")}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function buildValueInvoice(
  value: NonNullable<ReturnType<typeof useFactoryDispatchOrderDashboardState>["value"]>,
  date: ReturnType<typeof useFactoryDispatchOrderDashboardState>["date"]
) {
  return (
    value.invoice && (
      <div
        className="flex flex-wrap justify-between gap-3 rounded-xl border border-border bg-muted/20 p-3 text-xs"
        data-testid="dispatch-combined-invoice-evidence"
      >
        <div className="space-y-1">
          <p className="font-semibold">
            {value.summary.finalized ? (
              <FactoryLoadingMessage k="factory-loading.finalConsolidatedInvoice" />
            ) : (
              <FactoryLoadingMessage k="factory-loading.orderWideReconciliation" />
            )}
            {value.invoice.invoiceNumber ? " · " + value.invoice.invoiceNumber : ""}
          </p>
          <p className="text-muted-foreground">
            <FactoryLoadingMessage
              k="factory-loading.signed"
              params={{
                date: date(value.invoice.signedAt),
                value: value.invoice.signedBy
                  ? ` ${factoryLoadingText("factory-loading.user", { signedBy: String(value.invoice.signedBy) })}`
                  : "",
              }}
            />
          </p>
          <p className="text-muted-foreground">
            <FactoryLoadingMessage
              k="factory-loading.finalizedOriginalTruckPostings"
              params={{
                date: date(value.invoice.finalizedAt),
                count: value.invoice.includedPostingIds.length,
                count2: value.invoice.finalizationVoucherIds.length,
              }}
            />
          </p>
        </div>
        <Badge variant="outline" className="h-fit">
          {value.summary.finalized ? (
            <FactoryLoadingMessage k="factory-loading.oneInvoiceFinalized" />
          ) : value.summary.signed ? (
            <FactoryLoadingMessage k="factory-loading.signedAwaitingInvoice" />
          ) : (
            <FactoryLoadingMessage k="factory-loading.notYetSigned" />
          )}
        </Badge>
      </div>
    )
  );
}

function LoadedNowScannedEventsSection({
  value,
}: {
  value: NonNullable<ReturnType<typeof useFactoryDispatchOrderDashboardState>["value"]>;
}) {
  const { tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <span className="text-muted-foreground">
      {tNode("factory-loading.loadedNowScannedEvents", {
        originalLoadingBales: value.summary.originalLoadingBales,
        scannedBales: value.summary.scannedBales,
        unshippedBales: value.summary.unshippedBales,
        unexpectedScannedBales: value.summary.unexpectedScannedBales,
      })}
    </span>
  );
}
