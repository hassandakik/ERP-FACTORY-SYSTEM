/**
 * "Request Approval" tab in the existing Stock Transfer Order Send to WhatsApp.
 * Selects persisted, order-origin vouchers, never draft screen rows.
 */
import { Loader2, ShieldCheck, AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { confirmAction } from "@/components/ConfirmHost";
import { useStockTransferOrderApprovalRequestState, type Model } from "./useStockTransferOrderApprovalRequestState";
import { StockTransferOrderRecentApprovalRequests } from "./StockTransferOrderRecentApprovalRequests";
import { voidAsync } from "@/lib/voidAsync";

export function StockTransferOrderApprovalRequestPanel({ model, open }: { model: Model; open: boolean }) {
  const panelState = useStockTransferOrderApprovalRequestState(open, model);
  const { reviewBatchId, setReviewBatchId, config, recent, cancel } = panelState;
  return (
    <div className="space-y-4" data-testid="sto-wa-approval-request">
      <div className="rounded-lg border p-3 text-sm space-y-1">
        <p className="font-medium flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />
          One DONE records the full-batch decision for every pending revision in the selected orders
        </p>
        <p className="text-xs text-muted-foreground">
          All source locations are included. This sends one WhatsApp request to the approval group. The decision is
          recorded once. Stock approval and the final Excel delivery are implemented in Phases 4–5.
        </p>
      </div>
      <ExecutionWarnings state={panelState} />
      <ProviderWarnings state={panelState} />
      <ConnectionWarning state={panelState} />
      <DestinationSelector state={panelState} />
      <EligibleOrders state={panelState} />
      <LegacyEnrollment state={panelState} />
      <RequestButton state={panelState} />
      <RequestResult state={panelState} />
      {(recent.data?.batches.length || 0) > 0 && (
        <StockTransferOrderRecentApprovalRequests
          recent={recent}
          config={config}
          setReviewBatchId={setReviewBatchId}
          reviewBatchId={reviewBatchId}
          cancel={cancel}
        />
      )}
    </div>
  );
}

type ApprovalState = ReturnType<typeof useStockTransferOrderApprovalRequestState>;

function ExecutionWarnings({ state }: { state: ApprovalState }) {
  const { config } = state;
  return (
    <>
      {config.isError && <p className="text-sm text-destructive">Could not load WhatsApp approval settings.</p>}
      {config.data && !config.data.executionEnabled && (
        <p className="text-sm text-warning-soft-foreground">Automatic full-batch approvals are paused on the server.</p>
      )}
      {config.data && !config.data.deliveryEnabled && (
        <p className="text-sm text-warning-soft-foreground">
          Final Excel delivery is paused. New approval requests are disabled until it is enabled.
        </p>
      )}
    </>
  );
}

function ProviderWarnings({ state }: { state: ApprovalState }) {
  const { config } = state;
  return (
    <>
      {config.data && !config.data.webhookConfigured && (
        <p className="text-sm text-warning-soft-foreground">
          Approval webhook token is not configured yet; requests are disabled until the provider and ERP have the same
          Bearer token.
        </p>
      )}
      {config.data && (!config.data.settings.enabled || !config.data.connected) && (
        <p className="text-sm text-warning-soft-foreground">
          Enable approval settings and connect the main WhatsApp account in Export Center.
        </p>
      )}
    </>
  );
}

function ConnectionWarning({ state }: { state: ApprovalState }) {
  const { config, mainConnection } = state;
  return (
    config.data?.connected &&
    mainConnection.data?.state !== "authorized" && (
      <p className="text-sm text-warning-soft-foreground" data-testid="sto-wa-main-authorization-warning">
        {mainConnection.isFetching
          ? "Checking main WhatsApp authorization…"
          : mainConnection.data?.state === "invalidCredentials"
            ? "Main WhatsApp credentials were rejected (401/403). Update them in Settings → Export Center → Daily Export → WhatsApp Export. POS authorization does not count."
            : "Main WhatsApp must be authorized before sending an approval request. Check Main WhatsApp in Export Center."}
      </p>
    )
  );
}

function DestinationSelector({ state }: { state: ApprovalState }) {
  const { destinationId, config, selectDestination } = state;
  return (
    <div className="space-y-2">
      <Label>Destination (one destination per approval batch)</Label>
      <Select value={destinationId?.toString() || ""} onValueChange={selectDestination}>
        <SelectTrigger data-testid="sto-wa-select-destination">
          <SelectValue placeholder="Select destination" />
        </SelectTrigger>
        <SelectContent>
          {(config.data?.destinations || []).map((d) => (
            <SelectItem key={d.id} value={String(d.id)}>
              {d.name}
              {d.chatId && d.enabled ? "" : " — no recipient"}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function EligibleOrders({ state }: { state: ApprovalState }) {
  const { destinationId, selectedIds, setSelectedIds, eligible, available, pendingCount, send, toggle } = state;
  return (
    destinationId && (
      <div className="rounded-lg border">
        <div className="p-3 border-b flex items-center justify-between">
          <div className="font-medium text-sm">Saved orders awaiting revision approval</div>
          <Button size="icon" variant="ghost" onClick={voidAsync(() => eligible.refetch())} title="Refresh orders">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-h-64 overflow-y-auto p-3 space-y-2">
          {eligible.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading orders…</p>
          ) : eligible.isError ? (
            <p className="text-sm text-destructive">Could not load orders.</p>
          ) : eligible.data?.orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No eligible pending Stock Transfer Orders for this destination.
            </p>
          ) : (
            eligible.data?.orders.map((order) => (
              <label key={order.transferId} className="flex items-center gap-3 rounded-md border p-2.5">
                <Checkbox
                  checked={selectedIds.includes(order.transferId)}
                  disabled={order.reserved || send.isPending}
                  onCheckedChange={(checked) => toggle(order.transferId, checked === true)}
                />
                <span className="flex-1 text-sm font-medium">{order.voucherNumber}</span>
                <span className="text-xs text-muted-foreground">{order.pendingRevisions} revisions</span>
                {order.reserved && <Badge variant="secondary">Already in batch</Badge>}
              </label>
            ))
          )}
        </div>
        <div className="px-3 pb-3 flex items-center justify-between text-sm">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelectedIds(available.map((o) => o.transferId))}
            disabled={!available.length || send.isPending}
          >
            Select all eligible
          </Button>
          <span>
            {selectedIds.length} orders · {pendingCount} pending revisions
          </span>
        </div>
      </div>
    )
  );
}

function LegacyEnrollment({ state }: { state: ApprovalState }) {
  const { destinationId, legacyIds, setLegacyIds, config, legacy, enrollLegacy } = state;
  return (
    config.data?.canConfigure &&
    destinationId &&
    (legacy.data?.orders.length || 0) > 0 && (
      <div className="rounded-lg border p-3 space-y-2">
        <p className="font-medium text-sm">Older saved Stock Transfer Orders</p>
        <p className="text-xs text-muted-foreground">
          Orders created before this workflow need one-time admin enrollment. Only previously saved orders identified as
          Stock Transfer Orders appear here. This changes an order classification only — not its stock or accounting.
        </p>
        <div className="max-h-40 overflow-y-auto space-y-1">
          {legacy.data?.orders.map((order) => (
            <label key={order.transferId} className="flex gap-2 items-center text-sm rounded border p-2">
              <Checkbox
                checked={legacyIds.includes(order.transferId)}
                onCheckedChange={(checked) =>
                  setLegacyIds((ids) =>
                    checked ? [...new Set([...ids, order.transferId])] : ids.filter((id) => id !== order.transferId)
                  )
                }
              />
              {order.voucherNumber} · {order.pendingRevisions} revisions
            </label>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={enrollLegacy.isPending || !legacyIds.length}
          onClick={voidAsync(async () => {
            if (
              await confirmAction({
                title: "Confirm these are historical Stock Transfer Orders? Inventory and vouchers remain unchanged.",
                tone: "default",
              })
            )
              enrollLegacy.mutate();
          })}
        >
          {enrollLegacy.isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
          Enable {legacyIds.length} older orders
        </Button>
      </div>
    )
  );
}

function RequestButton({ state }: { state: ApprovalState }) {
  const { destinationId, selectedIds, result, config, mainConnection, send } = state;
  return (
    <Button
      className="w-full"
      disabled={
        mainConnection.data?.state !== "authorized" ||
        !config.data?.connected ||
        !config.data?.webhookConfigured ||
        !config.data?.executionEnabled ||
        !config.data?.deliveryEnabled ||
        !config.data?.settings.enabled ||
        !config.data?.destinations.some((d) => d.id === destinationId && d.chatId && d.enabled) ||
        selectedIds.length === 0 ||
        send.isPending ||
        !!result
      }
      onClick={() => send.mutate()}
      data-testid="sto-wa-send-approval-request"
    >
      {send.isPending ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : <ShieldCheck className="h-4 w-4 me-2" />}
      Request WhatsApp Approval — {selectedIds.length} Order{selectedIds.length === 1 ? "" : "s"}
    </Button>
  );
}

function RequestResult({ state }: { state: ApprovalState }) {
  const { setSelectedIds, result, setResult } = state;
  return (
    result && (
      <div className="rounded-md border p-3 space-y-2">
        {result.uncertain && <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />}
        <p className="text-sm font-medium">{result.message}</p>
        {result.batchKey && <p className="font-mono text-xs break-all">Batch: {result.batchKey}</p>}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setResult(null);
            setSelectedIds([]);
          }}
        >
          Start another request
        </Button>
      </div>
    )
  );
}
