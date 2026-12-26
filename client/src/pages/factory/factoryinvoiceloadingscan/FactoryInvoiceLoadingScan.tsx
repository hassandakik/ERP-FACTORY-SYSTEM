import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { FACTORY_MOBILE_ACTION_BAR_CLEARANCE } from "@/components/ui/factory-mobile";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Play, CheckCircle, Package, FilePlus } from "lucide-react";
import {
  BaleReferencesDialog,
  CancelSessionDialog,
  CompleteSessionDialog,
  SessionBalesDialog,
} from "./components/SessionDialogs";
import { SessionHistoryCard } from "./components/SessionHistoryCard";
import { useFactoryInvoiceLoadingScanState } from "./useFactoryInvoiceLoadingScanState";
import {
  FactoryInvoiceLoadingScanCardSection,
  FactoryInvoiceLoadingStartSessionCard,
} from "./FactoryInvoiceLoadingStartSessionCard";
import { EmptyState } from "@/components/ui/page-state";
import { FactoryInvoiceLoadingProgress } from "./FactoryInvoiceLoadingProgress";
import { FactoryInvoiceLoadingActiveSession } from "./FactoryInvoiceLoadingActiveSession";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

export default function FactoryInvoiceLoadingScan() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const {
    activeSessionId,
    autosaveForm,
    baleRefLine,
    cameraScanFeedback,
    cancelDialogOpen,
    cancelSessionMutation,
    completeDialogOpen,
    completeSessionMutation,
    createRemainingProformaMutation,
    createSessionMutation,
    currentBales,
    currentSession,
    doneLineCount,
    driverName,
    error,
    exportSessionExcel,
    formatDisplayDate,
    handleScan,
    invoiceId,
    isError,
    isFullyLoaded,
    isLoading,
    navigate,
    notes,
    pendingLines,
    removeBaleFromSessionMutation,
    scanBaleMutation,
    scanFlash,
    scanInput,
    scanMessage,
    scanRef,
    setActiveSessionId,
    setBaleRefLine,
    setCancelDialogOpen,
    setCompleteDialogOpen,
    setDriverName,
    setNotes,
    setScanInput,
    setShowStartForm,
    setTruckNo,
    setViewSessionId,
    show50Warning,
    showStartForm,
    summary,
    truckNo,
    viewSessionId,
  } = useFactoryInvoiceLoadingScanState();

  if (isLoading) {
    return (
      <div className="p-6 space-y-4 max-w-5xl mx-auto">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  const matchesLoadingSummary = () => isError || (!isLoading && !summary);
  if (matchesLoadingSummary()) {
    const msg = getMessage(error);
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 gap-3">
        <p className="text-destructive font-medium">{msg}</p>
        <Button variant="outline" onClick={() => navigate(`/factory/sales/invoices/${invoiceId}`)}>
          <ArrowLeft className="h-4 w-4 me-2 rtl:-scale-x-100" />
          {t("factory-loading.backToInvoice")}
        </Button>
      </div>
    );
  }

  if (!summary) return null;

  const inv = summary.invoice;

  const renderSessionState = () =>
    !activeSessionId &&
    !isFullyLoaded &&
    summary.totals.remaining > 0 &&
    summary.sessions.some((s) => s.status === "COMPLETED") && (
      <Card className="border-warning-soft-border">
        <CardContent className="pt-4 pb-4 flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <FilePlus className="h-5 w-5 text-warning-soft-foreground shrink-0" />
            <div className="min-w-0">
              <BalesNotLoadedNote summary={summary} />
              <p className="text-xs text-muted-foreground">{t("factory-loading.createANewProforma")}</p>
            </div>
          </div>
          <Button
            onClick={() => createRemainingProformaMutation.mutate()}
            disabled={createRemainingProformaMutation.isPending}
            data-testid="button-create-remaining-proforma"
          >
            <FilePlus className="h-4 w-4 me-1" />
            {createRemainingProformaMutation.isPending
              ? t("factory-loading.creating")
              : t("factory-loading.createProformaForRemaining")}
          </Button>
        </CardContent>
      </Card>
    );
  const renderEmptyState = () =>
    summary.sessions.length === 0 &&
    !showStartForm &&
    !activeSessionId && (
      <EmptyState
        icon={Package}
        title={t("factory-loading.noLoadingSessionsYet")}
        action={renderLoadingAction(isFullyLoaded, setShowStartForm)}
      />
    );
  return (
    <div
      className={`mx-auto flex min-h-full max-w-5xl flex-col space-y-4 sm:p-6 ${activeSessionId && currentSession ? `${FACTORY_MOBILE_ACTION_BAR_CLEARANCE} sm:pb-6` : ""}`}
    >
      <PageHeader
        title={
          <span data-testid="text-invoice-title">
            {inv.invoiceNumber || t("factory-loading.order3", { id: String(inv.id) })}
          </span>
        }
        backTarget={`/factory/sales/invoices/${invoiceId}`}
        meta={
          <>
            <Badge variant="default">{t("factory-loading.finalized")}</Badge>
            <Badge variant="outline" className="text-xs">
              {t("factory-loading.scanLoading")}
            </Badge>
            <span>
              {inv.customerName} · {inv.orderDate ? formatDisplayDate(inv.orderDate) : ""}
            </span>
          </>
        }
      />

      <FactoryInvoiceLoadingProgress summary={summary} />

      {isFullyLoaded && (
        <Card className="border-success-soft-border bg-success-soft">
          <ThisInvoiceIsFullySection summary={summary} />
        </Card>
      )}

      <FactoryInvoiceLoadingScanCardSection
        activeSessionId={activeSessionId}
        doneLineCount={doneLineCount}
        pendingLines={pendingLines}
        setBaleRefLine={setBaleRefLine}
      />

      {!activeSessionId && !isFullyLoaded && (
        <FactoryInvoiceLoadingStartSessionCard
          autosaveForm={autosaveForm}
          createSessionMutation={createSessionMutation}
          driverName={driverName}
          notes={notes}
          setDriverName={setDriverName}
          setNotes={setNotes}
          setShowStartForm={setShowStartForm}
          setTruckNo={setTruckNo}
          showStartForm={showStartForm}
          truckNo={truckNo}
        />
      )}

      {activeSessionId && currentSession && (
        <FactoryInvoiceLoadingActiveSession
          currentSession={currentSession}
          show50Warning={show50Warning}
          currentBales={currentBales}
          scanFlash={scanFlash}
          scanMessage={scanMessage}
          handleScan={handleScan}
          scanRef={scanRef}
          scanInput={scanInput}
          setScanInput={setScanInput}
          scanBaleMutation={scanBaleMutation}
          cameraScanFeedback={cameraScanFeedback}
          activeSessionId={activeSessionId}
          summary={summary}
          removeBaleFromSessionMutation={removeBaleFromSessionMutation}
          setCompleteDialogOpen={setCompleteDialogOpen}
          completeSessionMutation={completeSessionMutation}
          setCancelDialogOpen={setCancelDialogOpen}
          exportSessionExcel={exportSessionExcel}
        />
      )}

      {renderSessionState()}

      {summary.sessions.length > 0 && (
        <SessionHistoryCard
          invoiceId={invoiceId}
          sessions={summary.sessions}
          activeSessionId={activeSessionId}
          onViewSession={setViewSessionId}
          onResumeSession={setActiveSessionId}
        />
      )}
      {renderEmptyState()}

      <CompleteSessionDialog
        open={completeDialogOpen}
        onOpenChange={setCompleteDialogOpen}
        sessionId={activeSessionId}
        baleCount={currentBales.length}
        isPending={completeSessionMutation.isPending}
        onConfirm={() => {
          setCompleteDialogOpen(false);
          completeSessionMutation.mutate();
        }}
      />

      <CancelSessionDialog
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
        sessionId={activeSessionId}
        isPending={cancelSessionMutation.isPending}
        onConfirm={() => {
          setCancelDialogOpen(false);
          cancelSessionMutation.mutate();
        }}
      />

      <SessionBalesDialog
        sessionId={viewSessionId}
        onClose={() => setViewSessionId(null)}
        session={summary.sessions.find((s) => s.id === viewSessionId)}
        bales={summary.invoiceBales.filter((b) => b.loadedSessionId === viewSessionId)}
        removePending={removeBaleFromSessionMutation.isPending}
        onRemoveBale={(baleId) =>
          viewSessionId && removeBaleFromSessionMutation.mutate({ sessionId: viewSessionId, baleId })
        }
      />

      <BaleReferencesDialog
        line={baleRefLine}
        onClose={() => setBaleRefLine(null)}
        bales={baleRefLine ? summary.invoiceBales.filter((b) => b.articleCode === baleRefLine.code) : []}
      />
    </div>
  );
}

function getMessage(error: Error | null) {
  return error?.message || factoryLoadingText("factory-loading.invoiceNotFound");
}

function renderLoadingAction(isFullyLoaded: boolean, setShowStartForm: React.Dispatch<React.SetStateAction<boolean>>) {
  return !isFullyLoaded ? (
    <Button onClick={() => setShowStartForm(true)} data-testid="button-show-start-form-empty">
      <Play className="h-4 w-4 me-1" />
      <FactoryLoadingMessage k="factory-loading.startLoading" />
    </Button>
  ) : undefined;
}

function BalesNotLoadedNote({
  summary,
}: {
  summary: NonNullable<ReturnType<typeof useFactoryInvoiceLoadingScanState>["summary"]>;
}) {
  const { tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <p className="text-sm font-medium text-warning-soft-foreground">
      {tNode("factory-loading.balesNotLoaded", {
        count: Number(summary.totals.remaining),
        remaining: summary.totals.remaining,
      })}
    </p>
  );
}

function ThisInvoiceIsFullySection({
  summary,
}: {
  summary: NonNullable<ReturnType<typeof useFactoryInvoiceLoadingScanState>["summary"]>;
}) {
  const { tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <CardContent className="pt-4 pb-3 flex items-center gap-3">
      <CheckCircle className="h-5 w-5 text-success-soft-foreground shrink-0" />
      <p className="text-sm font-medium text-success-soft-foreground">
        {tNode("factory-loading.thisInvoiceIsFully", { invoiceBales: summary.totals.invoiceBales })}
      </p>
    </CardContent>
  );
}
