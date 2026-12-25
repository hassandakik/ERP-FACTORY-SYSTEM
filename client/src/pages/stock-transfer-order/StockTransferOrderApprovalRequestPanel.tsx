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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

export function StockTransferOrderApprovalRequestPanel({ model, open }: { model: Model; open: boolean }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const panelState = useStockTransferOrderApprovalRequestState(open, model);
  const { reviewBatchId, setReviewBatchId, config, recent, cancel } = panelState;
  return (
    <div className="space-y-4" data-testid="sto-wa-approval-request">
      <div className="rounded-lg border p-3 text-sm space-y-1">
        <p className="font-medium flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />
          {t("stock-transfer-order.oneDoneRecordsFull")}
        </p>
        <p className="text-xs text-muted-foreground">{t("stock-transfer-order.allSourceLocations")}</p>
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
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { config } = state;
  return (
    <>
      {config.isError && <p className="text-sm text-destructive">{t("stock-transfer-order.couldNotLoadWhatsapp")}</p>}
      {config.data && !config.data.executionEnabled && (
        <p className="text-sm text-warning-soft-foreground">{t("stock-transfer-order.automaticFullBatch")}</p>
      )}
      {config.data && !config.data.deliveryEnabled && (
        <p className="text-sm text-warning-soft-foreground">{t("stock-transfer-order.finalExcelDelivery")}</p>
      )}
    </>
  );
}

function ProviderWarnings({ state }: { state: ApprovalState }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { config } = state;
  return (
    <>
      {config.data && !config.data.webhookConfigured && (
        <p className="text-sm text-warning-soft-foreground">{t("stock-transfer-order.approvalWebhookToken")}</p>
      )}
      {config.data && (!config.data.settings.enabled || !config.data.connected) && (
        <p className="text-sm text-warning-soft-foreground">{t("stock-transfer-order.enableApproval")}</p>
      )}
    </>
  );
}

function ConnectionWarning({ state }: { state: ApprovalState }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { config, mainConnection } = state;
  return (
    config.data?.connected &&
    mainConnection.data?.state !== "authorized" && (
      <p className="text-sm text-warning-soft-foreground" data-testid="sto-wa-main-authorization-warning">
        {mainConnection.isFetching
          ? t("stock-transfer-order.checkingMainWhatsapp")
          : mainConnection.data?.state === "invalidCredentials"
            ? t("stock-transfer-order.mainWhatsapp")
            : t("stock-transfer-order.mainWhatsappMust")}
      </p>
    )
  );
}

function DestinationSelector({ state }: { state: ApprovalState }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { destinationId, config, selectDestination } = state;
  return (
    <div className="space-y-2">
      <Label>{t("stock-transfer-order.destinationOne")}</Label>
      <Select value={destinationId?.toString() || ""} onValueChange={selectDestination}>
        <SelectTrigger data-testid="sto-wa-select-destination">
          <SelectValue placeholder={t("stock-transfer-order.selectDestination")} />
        </SelectTrigger>
        <SelectContent>
          {(config.data?.destinations || []).map((d) => (
            <SelectItem key={d.id} value={String(d.id)}>
              {d.name}
              {d.chatId && d.enabled ? "" : ` ${t("stock-transfer-order.noRecipient")}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function EligibleOrders({ state }: { state: ApprovalState }) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const { destinationId, selectedIds, setSelectedIds, eligible, available, pendingCount, send, toggle } = state;
  return (
    destinationId && (
      <div className="rounded-lg border">
        <div className="p-3 border-b flex items-center justify-between">
          <div className="font-medium text-sm">{t("stock-transfer-order.savedOrdersAwaiting")}</div>
          <Button
            size="icon"
            variant="ghost"
            onClick={voidAsync(() => eligible.refetch())}
            title={t("stock-transfer-order.refreshOrders")}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-h-64 overflow-y-auto p-3 space-y-2">
          {eligible.isLoading ? (
            <p className="text-sm text-muted-foreground">{t("stock-transfer-order.loadingOrders")}</p>
          ) : eligible.isError ? (
            <p className="text-sm text-destructive">{t("stock-transfer-order.couldNotLoadOrders")}</p>
          ) : eligible.data?.orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("stock-transfer-order.noEligiblePending")}</p>
          ) : (
            eligible.data?.orders.map((order) => (
              <label key={order.transferId} className="flex items-center gap-3 rounded-md border p-2.5">
                <Checkbox
                  checked={selectedIds.includes(order.transferId)}
                  disabled={order.reserved || send.isPending}
                  onCheckedChange={(checked) => toggle(order.transferId, checked === true)}
                />
                <span className="flex-1 text-sm font-medium">{order.voucherNumber}</span>
                <span className="text-xs text-muted-foreground">
                  {tNode("stock-transfer-order.revisions", { pendingRevisions: order.pendingRevisions })}
                </span>
                {order.reserved && <Badge variant="secondary">{t("stock-transfer-order.alreadyBatch")}</Badge>}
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
            {t("stock-transfer-order.selectAllEligible")}
          </Button>
          <span>{tNode("stock-transfer-order.ordersPending", { count: selectedIds.length, pendingCount })}</span>
        </div>
      </div>
    )
  );
}

function LegacyEnrollment({ state }: { state: ApprovalState }) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const { destinationId, legacyIds, setLegacyIds, config, legacy, enrollLegacy } = state;
  return (
    config.data?.canConfigure &&
    destinationId &&
    (legacy.data?.orders.length || 0) > 0 && (
      <div className="rounded-lg border p-3 space-y-2">
        <p className="font-medium text-sm">{t("stock-transfer-order.olderSavedStock")}</p>
        <p className="text-xs text-muted-foreground">{t("stock-transfer-order.ordersCreatedBefore")}</p>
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
              {tNode("stock-transfer-order.revisionsLabel", {
                voucherNumber: order.voucherNumber,
                pendingRevisions: order.pendingRevisions,
              })}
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
          {tNode("stock-transfer-order.enableOlderOrders", { count: legacyIds.length })}
        </Button>
      </div>
    )
  );
}

function RequestButton({ state }: { state: ApprovalState }) {
  const { tNode } = useModuleTranslation(stockTransferOrderCatalog);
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
      {tNode("stock-transfer-order.requestWhatsapp", { count: selectedIds.length })}
    </Button>
  );
}

function RequestResult({ state }: { state: ApprovalState }) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const { setSelectedIds, result, setResult } = state;
  return (
    result && (
      <div className="rounded-md border p-3 space-y-2">
        {result.uncertain && <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />}
        <p className="text-sm font-medium">{result.message}</p>
        {result.batchKey && (
          <p className="font-mono text-xs break-all">
            {tNode("stock-transfer-order.batch", { batchKey: result.batchKey })}
          </p>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setResult(null);
            setSelectedIds([]);
          }}
        >
          {t("stock-transfer-order.startAnotherRequest")}
        </Button>
      </div>
    )
  );
}
