import { formatDateTime } from "@/lib/format/dates";
import { Calculator, Loader2, Lock, LockOpen, MessageCircle, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queryClient } from "@/lib/queryClient";
import type { RawStockRow } from "./RawStockTable";
import type { OffloadSupplierOption } from "./offloadDialogTypes";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useFixedProductionPlannerDialogState } from "./useFixedProductionPlannerDialogState";
import { API } from "@/lib/api/endpoints";
type PreviewControl = { id: string; open: boolean; ready: boolean; toggle: () => void };
type Model = ReturnType<typeof useFixedProductionPlannerDialogState>;

export function PlannerToolbar({ model, preview }: { model: Model; preview?: PreviewControl }) {
  const exportDisabled = disableExport(model);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2">
      {renderLockStatus(model)}
      <div className="flex flex-wrap items-center gap-2">
        {renderExports(model, exportDisabled, preview)}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (model.hasEdits) model.setHasEdits(false);
            model.setIsManualRefreshing(true);
            void (async () => {
              try {
                await Promise.all([
                  queryClient.refetchQueries({ queryKey: [API.factory.rawStock.path], exact: true }),
                  queryClient.refetchQueries({ queryKey: [API.factory.suppliers.path], exact: true }),
                  model.planQuery.refetch(),
                  model.otwQuery.refetch(),
                  model.categoryQuery.refetch(),
                ]);
                const latestStock = queryClient.getQueryData<RawStockRow[]>([API.factory.rawStock.path]);
                const latestSuppliers = queryClient.getQueryData<OffloadSupplierOption[]>([API.factory.suppliers.path]);
                if (latestStock) model.setStockSnapshot(latestStock);
                if (latestSuppliers) model.setSupplierSnapshot(latestSuppliers);
              } finally {
                model.setIsManualRefreshing(false);
              }
            })();
          }}
          disabled={model.pending || model.isManualRefreshing}
          className="gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${model.isManualRefreshing ? "animate-spin" : ""}`} />{" "}
          {model.tr("refresh")}
        </Button>
        {!model.recordChanges.allowed ? null : model.locked ? (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={!model.ready || model.pending}
            onClick={() => model.unlockMutation.mutate()}
          >
            <LockOpen className="h-3.5 w-3.5" />{" "}
            {model.unlockMutation.isPending ? model.tr("unlocking") : model.tr("unlockToEdit")}
          </Button>
        ) : (
          <Button size="sm" className="gap-1.5" disabled={!model.ready || model.pending} onClick={model.saveAndLock}>
            <Save className="h-3.5 w-3.5" />{" "}
            {model.saveMutation.isPending ? model.tr("saving") : model.tr("saveAndLock")}
          </Button>
        )}
      </div>
    </div>
  );
}
function renderLockStatus(model: ReturnType<typeof useFixedProductionPlannerDialogState>) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {model.locked ? (
        <Lock className="h-4 w-4 text-warning-soft-foreground" />
      ) : (
        <LockOpen className="h-4 w-4 text-success-soft-foreground" />
      )}
      <span className="font-semibold">
        {model.locked ? model.tr("savedAndLocked") : model.tr("unlockedForEditing")}
      </span>
      {model.planQuery.data?.updatedAt && (
        <span className="text-muted-foreground">
          {model.tr("lastSaved", { date: formatDateTime(model.planQuery.data.updatedAt) })}
        </span>
      )}
    </div>
  );
}

function renderExports(model: Model, exportDisabled: boolean, preview?: PreviewControl) {
  return (
    <>
      <ExportButton
        variant="outline"
        size="sm"
        className="gap-1.5"
        label={model.tr("downloadPng")}
        disabled={exportDisabled}
        onClick={() => {
          void model.downloadImage();
        }}
        data-testid="button-fixed-production-download-image"
      />
      {preview && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          aria-expanded={preview.open}
          aria-controls={preview.open ? preview.id : undefined}
          disabled={!preview.ready}
          onClick={preview.toggle}
        >
          <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
          {model.tr("previewMixCost")}
        </Button>
      )}
      {model.recordChanges.allowed && (
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={exportDisabled}
          onClick={() => model.whatsappMutation.mutate()}
          data-testid="button-fixed-production-send-whatsapp"
        >
          {model.whatsappMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <MessageCircle className="h-3.5 w-3.5" />
          )}
          {model.whatsappMutation.isPending ? model.tr("sending") : model.tr("sendWhatsapp")}
        </Button>
      )}
    </>
  );
}
function disableExport(model: ReturnType<typeof useFixedProductionPlannerDialogState>) {
  return !model.ready || !model.locked || model.reportRows.length === 0 || model.pending;
}
