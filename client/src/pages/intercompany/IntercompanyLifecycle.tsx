import { ErrorText } from "@/components/error-help/ErrorText";
import { LifecycleReceipt, NormalizeAccounts, DeleteLinkedOrders } from "./LifecycleActions";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIntercompanyLifecycleContentState } from "./useIntercompanyLifecycleContentState";
import { IntercompanyLifecycleContentCard } from "./IntercompanyLifecycleContentCard";
import { LifecycleTradeHeader } from "./LifecycleTradeHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";

export function IntercompanyLifecycleContent(props: { physicalContainerId?: number; embedded?: boolean }) {
  const { t, tNode } = useModuleTranslation(intercompanyCatalog);
  const state = useIntercompanyLifecycleContentState(props);
  const {
    canCancel,
    cancel,
    cashUnchanged,
    copy,
    date,
    embedded,
    evidence,
    goodsNotReceived,
    query,
    redistributed,
    setArrivalVerified,
    setCancelKey,
    setCashUnchanged,
    setCostVerified,
    setDate,
    setDeleteBothConfirmed,
    setEvidence,
    setGoodsNotReceived,
    setLocationId,
    setReceiptKey,
    setRedistributed,
    setSelectedTradeId,
    trade,
    visibleTrades,
  } = state;
  const renderDeleteLinkedOrders = (activeTrade: NonNullable<typeof trade>) => (
    <CardContent className="space-y-4">
      {activeTrade.canceled && <p>{t("intercompany.tradeCanceledOriginalSupplier")}</p>}
      {activeTrade.received && (
        <p>
          {tNode("intercompany.stockReceivedInErp", {
            locationId: activeTrade.received.locationId,
            voucherId: activeTrade.received.voucherId,
          })}
        </p>
      )}
      {activeTrade.state === "active" && !activeTrade.received && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="ic-phase5-date">{t("intercompany.actualPostingDate")}</Label>
              <Input id="ic-phase5-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="ic-phase5-evidence">{t("intercompany.arrivalOrCancellationSupportin")}</Label>
              <Input id="ic-phase5-evidence" value={evidence} onChange={(e) => setEvidence(e.target.value)} />
            </div>
          </div>
          <LifecycleReceipt state={state} trade={activeTrade} />
          <NormalizeAccounts state={state} trade={activeTrade} />
          <DeleteLinkedOrders state={state} trade={activeTrade} />
          <div className="space-y-3 rounded-lg border p-4">
            <h3 className="font-semibold">{t("intercompany.cancelBeforeGoodsAre")}</h3>
            <p className="text-sm text-muted-foreground">{t("intercompany.requiresOwnerDeveloperPermissi")}</p>
            {activeTrade.pendingSharedAllocation && (
              <ErrorText role="alert" className="text-destructive">
                {t("intercompany.aConfirmedSharedInvoice")}
              </ErrorText>
            )}
            {activeTrade.hasSharedInvoices && !activeTrade.pendingSharedAllocation && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={redistributed} onCheckedChange={(v) => setRedistributed(v === true)} />
                {t("intercompany.iReviewedTheAuthorized")}
              </label>
            )}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={goodsNotReceived} onCheckedChange={(v) => setGoodsNotReceived(v === true)} />
              {t("intercompany.iConfirmNeitherDestination")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={cashUnchanged} onCheckedChange={(v) => setCashUnchanged(v === true)} />
              {t("intercompany.iUnderstandThisDoes")}
            </label>
            <Button variant="destructive" disabled={!canCancel} onClick={() => cancel.mutate()}>
              {cancel.isPending ? t("intercompany.checkingBothLedgers") : t("intercompany.cancelInternalTradeWith")}
            </Button>
          </div>
        </>
      )}
    </CardContent>
  );
  return (
    <div
      className={embedded ? "space-y-4" : "w-full min-w-0 max-w-full space-y-6 pb-10"}
      data-testid="intercompany-phase5-lifecycle"
    >
      {!embedded && (
        <PageHeader
          title={t("intercompany.intercompanyReceivingCancellat")}
          subtitle={t("intercompany.receiveIntoTheActual")}
        />
      )}
      {!embedded && (
        <IntercompanyLifecycleContentCard
          query={query}
          setArrivalVerified={setArrivalVerified}
          setCancelKey={setCancelKey}
          setCashUnchanged={setCashUnchanged}
          setCostVerified={setCostVerified}
          setDeleteBothConfirmed={setDeleteBothConfirmed}
          setEvidence={setEvidence}
          setGoodsNotReceived={setGoodsNotReceived}
          setLocationId={setLocationId}
          setReceiptKey={setReceiptKey}
          setRedistributed={setRedistributed}
          setSelectedTradeId={setSelectedTradeId}
          visibleTrades={visibleTrades}
        />
      )}
      {embedded && query.isLoading && <LoadingState title={copy.loading} />}
      {embedded && query.isError && (
        <ErrorState
          title={copy.failed}
          description={query.error?.message}
          actionLabel={t("intercompany.retry")}
          onAction={() => void query.refetch()}
          actionPending={query.isFetching}
        />
      )}
      {embedded && query.isSuccess && visibleTrades.length === 0 && <EmptyState title={copy.unlinked} />}
      {trade && (
        <Card>
          <LifecycleTradeHeader trade={trade} />
          {renderDeleteLinkedOrders(trade)}
        </Card>
      )}
    </div>
  );
}

/** Route-level wrapper stays compatible with wouter RouteComponentProps. */
export default function IntercompanyLifecycle() {
  return <IntercompanyLifecycleContent />;
}
