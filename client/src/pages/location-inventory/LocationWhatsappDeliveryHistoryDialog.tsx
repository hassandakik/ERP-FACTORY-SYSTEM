import type { DeliveryEntry } from "./LocationWhatsappDeliveryHistoryDialogHelpers";
import { History, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  formatDateTime,
  sourceLabel,
  statusPresentation,
  type Props,
} from "./LocationWhatsappDeliveryHistoryDialogHelpers";
import { useLocationWhatsappDeliveryHistoryDialogState } from "./useLocationWhatsappDeliveryHistoryDialogState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  locationInventoryCatalog,
  LocationInventoryMessage,
  locationInventoryText,
} from "@/i18n/catalog/location-inventory";

export function LocationWhatsappDeliveryHistoryDialog({ location, companyId, canSendWithCost }: Props) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const { setOpen, open, retryingId, recordChanges, historyQuery, retryMutation, handleRetry, summary, deliveries } =
    useLocationWhatsappDeliveryHistoryDialogState({ location, companyId, canSendWithCost });

  const renderReleaseDebtEnglish = () => (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-md border p-3">
        <p className="text-xs text-muted-foreground">{t("location-inventory.lastSuccessfulSend")}</p>
        <p className="text-sm font-medium mt-1">{formatDateTime(summary?.lastSentAt ?? null)}</p>
        {summary?.lastSentAt && (
          <p className="text-xs text-muted-foreground mt-1">
            {summary.lastSentSource ? sourceLabel(summary.lastSentSource) : ""}
            {summary.lastSentIncludeCost == null
              ? ""
              : ` · ${summary.lastSentIncludeCost ? "WITH COST" : "WITHOUT COST"}`}
          </p>
        )}
      </div>
      <div className="rounded-md border p-3">
        <p className="text-xs text-muted-foreground">{t("location-inventory.latestAttempt")}</p>
        <p className="text-sm font-medium mt-1">
          {summary?.latestStatus
            ? statusPresentation(summary.latestStatus).label
            : t("location-inventory.noAttemptsYet")}
        </p>
        <p className="text-xs text-muted-foreground mt-1">{formatDateTime(summary?.latestAt ?? null)}</p>
      </div>
    </div>
  );
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="gap-2"
        onClick={() => setOpen(true)}
        data-testid="button-location-stock-history"
      >
        <History className="h-4 w-4" /> {t("location-inventory.history")}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-[760px] max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-5 pt-5 pb-3 border-b">
            <div className="flex items-start justify-between gap-3 pe-8">
              <div>
                <DialogTitle className="flex items-center gap-2">
                  <History className="h-5 w-5" />
                  <span>{t("location-inventory.whatsappStockDeliveryHistory")}</span>
                </DialogTitle>
                <DialogDescription className="mt-1">
                  {tNode("location-inventory.manualAutomaticAndRetry", { name: <strong>{location.name}</strong> })}
                </DialogDescription>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="gap-2 shrink-0"
                onClick={voidAsync(() => historyQuery.refetch())}
                disabled={historyQuery.isFetching}
                data-testid="button-refresh-location-stock-history"
              >
                {historyQuery.isFetching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">{t("location-inventory.refresh")}</span>
              </Button>
            </div>
          </DialogHeader>
          <div className="overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
            {historyQuery.isLoading ? (
              <div className="py-12 flex items-center justify-center text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin me-2" />
                <span>{t("location-inventory.loadingDeliveryHistory")}</span>
              </div>
            ) : historyQuery.isError ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
                <p className="font-medium">{t("location-inventory.couldNotLoadDelivery")}</p>
                <p className="mt-1">
                  {historyQuery.error instanceof Error
                    ? historyQuery.error.message
                    : t("location-inventory.unknownError")}
                </p>
                <Button variant="outline" size="sm" className="mt-3" onClick={voidAsync(() => historyQuery.refetch())}>
                  {t("location-inventory.retryLoading")}
                </Button>
              </div>
            ) : (
              <>
                {renderReleaseDebtEnglish()}
                {deliveries.length === 0 ? (
                  <div className="rounded-md border border-dashed py-12 text-center text-sm text-muted-foreground">
                    {t("location-inventory.noWhatsappStockReports")}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {deliveries.map((delivery) => {
                      const status = statusPresentation(delivery.status);
                      const StatusIcon = status.Icon;
                      const costRetryRestricted = delivery.includeCost && !canSendWithCost;
                      const renderStatusIcon = () => (
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1.5 text-sm font-semibold",
                                  status.className
                                )}
                              >
                                <StatusIcon
                                  className={cn("h-4 w-4", delivery.status === "running" && "animate-pulse")}
                                />
                                {status.label}
                              </span>
                              <span className="text-xs rounded-full bg-muted px-2 py-0.5">
                                {sourceLabel(delivery.source)}
                              </span>
                              <span className="text-xs rounded-full bg-muted px-2 py-0.5 font-medium">
                                {delivery.includeCost
                                  ? t("location-inventory.withCost")
                                  : t("location-inventory.withoutCost")}
                              </span>
                              {delivery.retryOfId && (
                                <span className="text-xs text-muted-foreground">
                                  {tNode("location-inventory.retryOf", { retryOfId: delivery.retryOfId })}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1.5">
                              {tNode("location-inventory.attempt", {
                                id: delivery.id,
                                startedAt: formatDateTime(delivery.startedAt),
                              })}
                            </p>
                          </div>

                          {recordChanges.allowed && delivery.canRetry && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2 shrink-0"
                              disabled={retryMutation.isPending || costRetryRestricted}
                              title={
                                costRetryRestricted
                                  ? t("location-inventory.costPriceAndTotal")
                                  : t("location-inventory.retryUsingFreshLive")
                              }
                              onClick={() => handleRetry(delivery)}
                              data-testid={`button-retry-location-stock-delivery-${delivery.id}`}
                            >
                              {retryingId === delivery.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <RotateCcw className="h-4 w-4" />
                              )}
                              {t("location-inventory.retry")}
                            </Button>
                          )}
                        </div>
                      );
                      return (
                        <div
                          key={delivery.id}
                          className="rounded-lg border p-3 sm:p-4 space-y-3"
                          data-testid={`location-stock-delivery-${delivery.id}`}
                        >
                          {renderStatusIcon()}

                          <DeliveryFacts delivery={delivery} />

                          {delivery.fileName && (
                            <p className="text-xs text-muted-foreground break-all">
                              <span className="font-medium text-foreground/80">
                                {t("location-inventory.reportFile")}
                              </span>{" "}
                              {delivery.fileName}
                            </p>
                          )}

                          <p className="text-xs text-muted-foreground">
                            {tNode("location-inventory.filters", {
                              value: delivery.includeZeroStock
                                ? t("location-inventory.includeZero")
                                : t("location-inventory.excludeZero"),
                              value2: delivery.includeNegativeStock
                                ? t("location-inventory.includeNegative")
                                : t("location-inventory.excludeNegative"),
                            })}
                          </p>

                          {delivery.error && (
                            <div className="rounded-md bg-destructive/5 border border-destructive/20 px-3 py-2 text-xs text-destructive wrap-break-word">
                              {delivery.error}
                            </div>
                          )}
                          {renderRetryRestriction(costRetryRestricted, delivery)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function renderRetryRestriction(costRetryRestricted: boolean, delivery: DeliveryEntry) {
  return (
    costRetryRestricted &&
    delivery.canRetry && (
      <p className="text-xs text-muted-foreground">
        <LocationInventoryMessage k="location-inventory.thisWithCostAttempt" />
      </p>
    )
  );
}

function deliveryInitiator(delivery: DeliveryEntry) {
  return (
    delivery.initiatedByUsername || delivery.initiatedByUserId || locationInventoryText("location-inventory.system")
  );
}

function DeliveryFacts({ delivery }: { delivery: DeliveryEntry }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <span className="text-muted-foreground">{t("location-inventory.destination")}</span>{" "}
        {delivery.destinationGroupName || t("location-inventory.linkedWhatsappGroup")}
      </div>
      <div>
        <span className="text-muted-foreground">{t("location-inventory.user")}</span> {deliveryInitiator(delivery)}
      </div>
      <div>
        <span className="text-muted-foreground">{t("location-inventory.generated")}</span>{" "}
        {formatDateTime(delivery.reportGeneratedAt)}
      </div>
      <div>
        <span className="text-muted-foreground">{t("location-inventory.items5")}</span> {delivery.itemCount ?? "—"}
      </div>
      <div>
        <span className="text-muted-foreground">{t("location-inventory.pages")}</span> {delivery.pageCount ?? "—"}
      </div>
      <div>
        <span className="text-muted-foreground">{t("location-inventory.completed")}</span>{" "}
        {formatDateTime(delivery.completedAt)}
      </div>
      {delivery.scheduledFor && (
        <div>
          <span className="text-muted-foreground">{t("location-inventory.scheduledDay")}</span> {delivery.scheduledFor}
        </div>
      )}
      {delivery.stockGroupName && (
        <div>
          <span className="text-muted-foreground">{t("location-inventory.stockGroup3")}</span> {delivery.stockGroupName}
        </div>
      )}
      {delivery.categoryName && (
        <div>
          <span className="text-muted-foreground">{t("location-inventory.category3")}</span> {delivery.categoryName}
        </div>
      )}
    </div>
  );
}
