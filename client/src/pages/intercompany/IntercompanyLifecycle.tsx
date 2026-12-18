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

export function IntercompanyLifecycleContent(props: { physicalContainerId?: number; embedded?: boolean }) {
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
    reason,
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
    setReason,
    setReceiptKey,
    setRedistributed,
    setSelectedTradeId,
    trade,
    visibleTrades,
  } = state;

  return (
    <div
      className={embedded ? "space-y-4" : "w-full min-w-0 max-w-full space-y-6 pb-10"}
      data-testid="intercompany-phase5-lifecycle"
    >
      {!embedded && (
        <PageHeader
          title="Intercompany Receiving & Cancellation"
          subtitle="Receive into the actual destination ERP, or reverse an unreceived internal sale. The original physical container and cash transfers are never duplicated."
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
          setReason={setReason}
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
          actionLabel="Retry"
          onAction={() => void query.refetch()}
          actionPending={query.isFetching}
        />
      )}
      {embedded && query.isSuccess && visibleTrades.length === 0 && <EmptyState title={copy.unlinked} />}
      {trade && (
        <Card>
          <LifecycleTradeHeader trade={trade} />
          <CardContent className="space-y-4">
            {trade.canceled && (
              <p>Trade canceled. Original supplier invoices and real cash transactions remain auditable.</p>
            )}
            {trade.received && (
              <p>
                Stock received in ERP location #{trade.received.locationId}, voucher #{trade.received.voucherId}.
                Further receipt and cancellation are disabled.
              </p>
            )}
            {trade.state === "active" && !trade.received && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="ic-phase5-date">Actual posting date</Label>
                    <Input id="ic-phase5-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="ic-phase5-reason">Documented accounting reason</Label>
                    <Input id="ic-phase5-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="ic-phase5-evidence">Arrival or cancellation supporting evidence</Label>
                    <Input id="ic-phase5-evidence" value={evidence} onChange={(e) => setEvidence(e.target.value)} />
                  </div>
                </div>
                <LifecycleReceipt state={state} trade={trade} />
                <NormalizeAccounts state={state} trade={trade} />
                <DeleteLinkedOrders state={state} trade={trade} />
                <div className="space-y-3 rounded-lg border p-4">
                  <h3 className="font-semibold">Cancel before goods are received</h3>
                  <p className="text-sm text-muted-foreground">
                    Requires Owner/Developer permission. Cancels the internal sale and GIT/payable with balancing
                    vouchers; keeps the external supplier purchase, bank movements and original-pair credit history.
                  </p>
                  {trade.pendingSharedAllocation && (
                    <p role="alert" className="text-destructive">
                      A confirmed shared invoice still allocates cost to this container. A dedicated Shared Charge
                      Editor must first redistribute that amount to other active linked containers while preserving the
                      invoice total.
                    </p>
                  )}
                  {trade.hasSharedInvoices && !trade.pendingSharedAllocation && (
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox checked={redistributed} onCheckedChange={(v) => setRedistributed(v === true)} />I
                      reviewed the authorized shared-invoice redistribution and unchanged external face total
                    </label>
                  )}
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={goodsNotReceived} onCheckedChange={(v) => setGoodsNotReceived(v === true)} />I
                    confirm neither destination inventory nor downstream sales/transfers have received these goods
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={cashUnchanged} onCheckedChange={(v) => setCashUnchanged(v === true)} />I
                    understand this does not refund or reverse any real cash or bank payment
                  </label>
                  <Button variant="destructive" disabled={!canCancel} onClick={() => cancel.mutate()}>
                    {cancel.isPending ? "Checking both ledgers…" : "Cancel internal trade with paired accounting"}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** Route-level wrapper stays compatible with wouter RouteComponentProps. */
export default function IntercompanyLifecycle() {
  return <IntercompanyLifecycleContent />;
}
