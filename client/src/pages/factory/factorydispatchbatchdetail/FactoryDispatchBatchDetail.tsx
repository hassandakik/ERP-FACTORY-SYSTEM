import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { Plus, Package, Eye, AlertTriangle, ArrowLeft, ExternalLink, ChevronDown, ChevronUp } from "lucide-react";

import {
  FactoryDispatchBatchDetailDialogSection,
  FactoryDispatchBatchDetailReopenDialog,
  FactoryDispatchBatchDetailSection,
} from "./useFactoryDispatchBatchDetailState";
import {
  useFactoryDispatchBatchDetailModel,
  deriveFactoryDispatchBatchDetailView,
} from "./FactoryDispatchBatchDetailModel";
import { FactoryDispatchBatchDetailBody } from "./FactoryDispatchBatchDetailBody";
import { FactoryDispatchInvoicePreviewDialog } from "./FactoryDispatchInvoicePreviewDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export default function FactoryDispatchBatchDetail() {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const bd = useFactoryDispatchBatchDetailModel();

  if (!bd.batchId) return null;

  if (bd.me && !bd.isDeveloper) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
        <p className="text-sm">{t("factory-loading.dispatchBatchesIsOnly")}</p>
      </div>
    );
  }

  if (bd.isLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (bd.isError || !bd.data) {
    return (
      <div className="p-6">
        <FailedToLoadDispatchSection bd={bd} />
      </div>
    );
  }
  const view = deriveFactoryDispatchBatchDetailView({ bd: { ...bd, batchId: bd.batchId, data: bd.data } });
  const { finalInvoice } = view;

  const renderDeveloperDetails = () =>
    bd.isDeveloper && (
      <Card className="mx-4 mb-4">
        <CardContent className="pt-3 pb-3">
          <button
            className="flex items-center gap-2 w-full text-sm font-medium text-start"
            onClick={() => bd.setShowBales((v) => !v)}
            data-testid="button-toggle-bales"
          >
            <Package className="w-4 h-4 text-muted-foreground" />
            {t("factory-loading.scannedBales2")}
            {bd.data &&
              (() => {
                const tb = (bd.data.articleTotals || []).reduce((s, a) => s + parseInt(String(a.scannedQty || 0)), 0);
                const tw = (bd.data.articleTotals || []).reduce((s, a) => s + parseFloat(a.scannedWeightKg || "0"), 0);
                return (
                  <span className="text-xs text-muted-foreground font-normal ms-1">
                    {tNode("factory-loading.balesKg4", { tb, fmt: formatNumber(tw) })}
                  </span>
                );
              })()}
            <span className="ms-auto text-muted-foreground">
              {bd.showBales ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {bd.showBales && <FactoryDispatchBatchDetailSection auditScans={bd.auditScans} batchId={bd.batchId} />}
        </CardContent>
      </Card>
    );
  const renderExternalLink = () => (
    <PageHeader
      title={
        <span className="flex items-center gap-2">
          <span className="font-mono">{view.batch.batchNumber}</span>
          <Badge className={view.batchCfg.className}>{view.batchCfg.label}</Badge>
        </span>
      }
      subtitle={`${view.customerName || "—"} · ${bd.formatDisplayDate(view.batch.batchDate)}${view.batch.destination ? ` · ${view.batch.destination}` : ""}`}
    >
      <div className="flex flex-wrap gap-2">
        {!view.isReadOnly && (
          <>
            {view.canChangeBatch && (
              <Button variant="outline" onClick={() => bd.setAddRideOpen(true)} data-testid="button-add-truck-ride">
                <Plus className="w-4 h-4 me-1" /> {t("factory-loading.addTruckRide")}
              </Button>
            )}
            <Button variant="outline" onClick={() => bd.setPreviewOpen(true)} data-testid="button-preview-invoice">
              <Eye className="w-4 h-4 me-1" /> {t("factory-loading.previewInvoice")}
            </Button>
            {view.canChangeBatch && (
              <Button
                variant="outline"
                className="text-destructive"
                onClick={() => bd.setCancelOpen(true)}
                data-testid="button-cancel-batch"
              >
                {t("factory-loading.cancelBatch")}
              </Button>
            )}
          </>
        )}
        {view.batch.status === "INVOICED" && finalInvoice && (
          <Button
            variant="outline"
            onClick={() => bd.navigate(`/factory/sales/invoices/${finalInvoice.id}`)}
            data-testid="button-view-invoice"
          >
            <ExternalLink className="w-4 h-4 me-1" />{" "}
            {tNode("factory-loading.viewInvoice", { invoiceNumber: finalInvoice.invoiceNumber })}
          </Button>
        )}
      </div>
    </PageHeader>
  );
  return (
    <div className="flex flex-col h-full">
      {renderExternalLink()}

      <FactoryDispatchBatchDetailBody bd={bd} view={view} batchId={bd.batchId} />

      {/* ── Scanned Bales Section (Developer only) ───────────────────────── */}
      {renderDeveloperDetails()}

      <FactoryDispatchBatchDetailDialogSection
        addRideMutation={bd.addRideMutation}
        addRideOpen={bd.addRideOpen}
        rideForm={bd.rideForm}
        setAddRideOpen={bd.setAddRideOpen}
        setRideForm={bd.setRideForm}
      />

      <FactoryDispatchInvoicePreviewDialog bd={bd} view={view} />

      <AlertDialog open={bd.generateOpen} onOpenChange={bd.setGenerateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-loading.generateFinalInvoice")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tNode("factory-loading.thisWillCreateAn", {
                strong: (
                  <strong>
                    {tNode("factory-loading.bales2", { totalBales: bd.preview?.totals?.totalBales || 0 })}
                  </strong>
                ),
                currency: (
                  <strong>
                    {view.batch.currency} {formatNumber(bd.preview?.totals?.grandTotal || 0)}
                  </strong>
                ),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("factory-loading.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => bd.generateMutation.mutate()}
              disabled={bd.generateMutation.isPending}
              data-testid="button-confirm-generate-invoice"
            >
              {bd.generateMutation.isPending
                ? t("factory-loading.generating")
                : t("factory-loading.yesGenerateInvoice")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bd.cancelOpen} onOpenChange={bd.setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-loading.cancelDispatchBatch")}</AlertDialogTitle>
            <AlertDialogDescription>{t("factory-loading.allScannedBalesWill")}</AlertDialogDescription>
          </AlertDialogHeader>
          <KeepBatchAlertDialogFooter bd={bd} />
        </AlertDialogContent>
      </AlertDialog>

      <FactoryDispatchBatchDetailReopenDialog
        reopenRideId={bd.reopenRideId}
        reopenRideMutation={bd.reopenRideMutation}
        setReopenRideId={bd.setReopenRideId}
      />
    </div>
  );
}

function FailedToLoadDispatchSection({ bd }: { bd: ReturnType<typeof useFactoryDispatchBatchDetailModel> }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-muted-foreground">
      <AlertTriangle className="w-8 h-8" />
      <p>{bd.error?.message || t("factory-loading.failedToLoadDispatch")}</p>
      <Button variant="outline" onClick={() => bd.navigate("/factory/dispatch-batches")}>
        <ArrowLeft className="w-4 h-4 me-1 rtl:-scale-x-100" /> {t("factory-loading.backToList")}
      </Button>
    </div>
  );
}

function KeepBatchAlertDialogFooter({ bd }: { bd: ReturnType<typeof useFactoryDispatchBatchDetailModel> }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <AlertDialogFooter>
      <AlertDialogCancel>{t("factory-loading.keepBatch")}</AlertDialogCancel>
      <AlertDialogAction
        onClick={() => bd.cancelMutation.mutate()}
        disabled={bd.cancelMutation.isPending}
        className="bg-destructive text-destructive-foreground"
        data-testid="button-confirm-cancel-batch"
      >
        {bd.cancelMutation.isPending ? t("factory-loading.cancelling") : t("factory-loading.cancelBatch")}
      </AlertDialogAction>
    </AlertDialogFooter>
  );
}
