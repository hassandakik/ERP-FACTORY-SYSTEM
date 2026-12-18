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

export default function FactoryInvoiceLoadingScan() {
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
          Back to Invoice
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
              <p className="text-sm font-medium text-warning-soft-foreground">
                {summary.totals.remaining} bale{summary.totals.remaining !== 1 ? "s" : ""} not loaded
              </p>
              <p className="text-xs text-muted-foreground">
                Create a new proforma with the remaining items so you can start a new loading.
              </p>
            </div>
          </div>
          <Button
            onClick={() => createRemainingProformaMutation.mutate()}
            disabled={createRemainingProformaMutation.isPending}
            data-testid="button-create-remaining-proforma"
          >
            <FilePlus className="h-4 w-4 me-1" />
            {createRemainingProformaMutation.isPending ? "Creating…" : "Create Proforma for Remaining"}
          </Button>
        </CardContent>
      </Card>
    );
  const renderEmptyState = () => summary.sessions.length === 0 && !showStartForm && !activeSessionId && (
      <EmptyState
        icon={Package}
        title="No loading sessions yet for this invoice."
        action={renderLoadingAction(isFullyLoaded, setShowStartForm)}
      />
    );
  return (
    <div
      className={`mx-auto flex min-h-full max-w-5xl flex-col space-y-4 sm:p-6 ${activeSessionId && currentSession ? `${FACTORY_MOBILE_ACTION_BAR_CLEARANCE} sm:pb-6` : ""}`}
    >
      <PageHeader
        title={<span data-testid="text-invoice-title">{inv.invoiceNumber || `Order #${inv.id}`}</span>}
        backTarget={`/factory/sales/invoices/${invoiceId}`}
        meta={
          <>
            <Badge variant="default">Finalized</Badge>
            <Badge variant="outline" className="text-xs">
              Scan Loading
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
          <CardContent className="pt-4 pb-3 flex items-center gap-3">
            <CheckCircle className="h-5 w-5 text-success-soft-foreground shrink-0" />
            <p className="text-sm font-medium text-success-soft-foreground">
              This invoice is fully loaded — all {summary.totals.invoiceBales} bales have been assigned to loading
              sessions.
            </p>
          </CardContent>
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
  return error?.message || "Invoice not found";
}

function renderLoadingAction(isFullyLoaded: boolean, setShowStartForm: React.Dispatch<React.SetStateAction<boolean>>) {
  return !isFullyLoaded ? (
    <Button onClick={() => setShowStartForm(true)} data-testid="button-show-start-form-empty">
      <Play className="h-4 w-4 me-1" />
      Start Loading
    </Button>
  ) : undefined;
}
