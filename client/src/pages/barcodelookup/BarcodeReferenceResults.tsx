import { formatDateTime } from "@/lib/format";
import { ArchiveRestore, ArrowLeftRight, Hash, History, Layers, Pencil, Trash2, Undo2, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BaleStatusBadge } from "./components/BaleStatusBadge";
import {
  LinkedProductCard,
  LoadedOrderCard,
  MixBatchCard,
  PressingBatchCard,
  SourceContainersCard,
  type BarcodeLookupModel,
} from "./BarcodeReferenceResultsLoadedOrderCard";
import { BarcodeReferenceSummaryCard } from "./BarcodeReferenceSummaryCard";
import { BarcodeBaleStockActions } from "./BarcodeBaleStockActions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog, BarcodelookupMessage } from "@/i18n/catalog/barcodelookup";

export function BarcodeReferenceResults({ model }: { model: BarcodeLookupModel }) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  const result = model.referenceResult;
  if (!result) return null;

  if (!result.labelPrint && !result.baleInfo) {
    return (
      <div className="rounded-2xl border border-blue-200/70 bg-blue-50 p-8 text-center text-muted-foreground shadow-sm dark:border-blue-400/25 dark:bg-slate-900 ">
        <Hash className="h-10 w-10 mx-auto mb-3 opacity-25" />
        <p className="text-sm">
          {tNode("barcodelookup.noRecordFound", {
            searchValue: <span className="font-mono">{model.searchValue}</span>,
          })}
        </p>
      </div>
    );
  }

  const { labelPrint, baleInfo } = result;
  const reference = baleInfo?.referenceNumber || labelPrint?.referenceNumber || model.referenceLookup.variables || "";
  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border border-indigo-200/80 bg-white shadow-[0_12px_38px_-24px_rgba(30,64,175,0.35)] dark:border-indigo-400/25 dark:bg-card dark:shadow-[0_16px_44px_-25px_rgba(79,70,229,0.45)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-blue-50 px-4 py-4 dark:border-indigo-300/20 dark:bg-card sm:px-5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
              <Layers className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="text-base font-bold tracking-tight sm:text-lg">{t("barcodelookup.baleReferenceDetails")}</h3>
            {baleInfo && <BaleStatusBadge status={baleInfo.status} />}
          </div>
          {model.isAdmin && model.canChangeExistingRecords && (
            <BaleActions model={model} result={result} reference={reference} />
          )}
        </div>

        <BarcodeReferenceSummaryCard labelPrint={labelPrint} model={model} baleInfo={baleInfo} result={result} />
        {baleInfo?.status === "LOST" && (
          <p className="mx-4 mb-4 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
            {t("barcodelookup.lostPhysicalStock")}
          </p>
        )}
      </section>

      {result.auditHistory.length > 0 && <BaleHistory result={result} />}

      {result.loadedOnOrder && <LoadedOrderCard model={model} />}
      {result.containers_used.length > 0 && <SourceContainersCard model={model} />}
      {result.mixBatch && <MixBatchCard model={model} />}
      {result.pressingBatch && <PressingBatchCard model={model} />}
      {result.product && <LinkedProductCard model={model} />}
    </div>
  );
}

function renderButtonChangeProduct(baleInfo: import("./types").BaleInfo | null, openProductChange: () => void) {
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-9 rounded-lg border-border bg-white/70 font-medium dark:bg-slate-900/50"
      disabled={!baleInfo || !!baleInfo.archivedRecord || baleInfo.status === "LOST"}
      onClick={openProductChange}
      data-testid="button-change-product"
    >
      <Pencil className="h-3.5 w-3.5 me-1" />
      <BarcodelookupMessage k="barcodelookup.changeProduct" />
    </Button>
  );
}

function renderSwapBaleButton(openSwap: () => void) {
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-9 rounded-lg border-warning-soft-border bg-amber-50/70 font-medium hover:bg-warning-soft dark:bg-amber-500/10"
      onClick={openSwap}
      data-testid="button-swap-bale"
    >
      <ArrowLeftRight className="h-3.5 w-3.5 me-1 text-warning-soft-foreground" />
      <BarcodelookupMessage k="barcodelookup.swapBale" />
    </Button>
  );
}

type ReferenceProps = { model: BarcodeLookupModel; result: NonNullable<BarcodeLookupModel["referenceResult"]> };

function BaleActions({ model, result, reference }: ReferenceProps & { reference: string }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const { baleInfo } = result;
  const { isOpenLoading, canReturnToStock } = baleAvailability(result);
  const openSwap = () => {
    model.setSwapRef("");
    model.setSwapPreview(null);
    model.setShowSwapDialog(true);
  };
  const openProductChange = () => {
    model.setSelectedNewProductId(null);
    model.setChangeProductSearch("");
    model.setShowChangeProductDialog(true);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!isOpenLoading && <StockActions model={model} result={result} reference={reference} />}
      <RecoveryAction model={model} result={result} />
      {(baleInfo?.status === "RESERVED_FOR_ORDER" || baleInfo?.status === "RESERVED" || baleInfo?.status === "SOLD") &&
        renderSwapBaleButton(openSwap)}
      {baleInfo && canReturnToStock && (
        <Button
          size="sm"
          variant="outline"
          className="h-9 rounded-lg border-blue-400/50 bg-blue-50/60 font-medium hover:bg-blue-100 dark:border-blue-400/50 dark:bg-blue-500/10 dark:hover:bg-blue-500/20"
          onClick={() => model.setShowReturnToStockDialog(true)}
          data-testid="button-return-to-stock"
        >
          <Undo2 className="h-3.5 w-3.5 me-1 text-blue-500" />
          {t("barcodelookup.returnStock")}
        </Button>
      )}
      {renderButtonChangeProduct(baleInfo, openProductChange)}
      <Button
        size="sm"
        variant="destructive"
        className="h-9 rounded-lg font-semibold shadow-sm shadow-red-500/15"
        disabled={!baleInfo || !!baleInfo.archivedRecord || baleInfo.status === "LOST"}
        onClick={() => model.setShowDeleteDialog(true)}
        data-testid="button-delete-bale-everywhere"
      >
        <Trash2 className="h-3.5 w-3.5 me-1" />
        {t("barcodelookup.deleteBale")}
      </Button>
    </div>
  );
}

function RecoveryAction({ model, result }: ReferenceProps) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const { baleInfo } = result;
  return (
    (result.legacyMissingRecord || baleInfo?.status === "DELETED" || baleInfo?.status === "REMOVED") && (
      <Button
        size="sm"
        variant="outline"
        className="h-9 rounded-lg border-blue-300/60 bg-white/70 font-medium dark:border-blue-400/30 dark:bg-slate-950/30"
        disabled={model.restoreDeletedMutation.isPending}
        onClick={() => model.setShowRestoreDeletedDialog(true)}
        data-testid="button-restore-deleted"
      >
        <ArchiveRestore className="h-3.5 w-3.5 me-1" />
        {model.restoreDeletedMutation.isPending
          ? t("barcodelookup.restoringLabel")
          : result.legacyMissingRecord
            ? t("barcodelookup.recoverMissingBale")
            : baleInfo?.archivedRecord
              ? t("barcodelookup.recoverDeletedRecordLabel")
              : t("barcodelookup.restoreStock")}
      </Button>
    )
  );
}

function BaleHistory({ result }: Pick<ReferenceProps, "result">) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
        <History className="h-4 w-4 text-muted-foreground" />
        <span className="font-semibold text-sm">{t("barcodelookup.changeLog")}</span>
      </div>
      <div className="px-4 divide-y">
        {result.auditHistory.map((entry) => {
          const changedFields = entry.changes ? Object.keys(entry.changes) : [];
          const actionLabel =
            entry.action === "create"
              ? t("barcodelookup.created")
              : entry.action === "delete"
                ? t("barcodelookup.deleted")
                : entry.action === "restore"
                  ? t("barcodelookup.restored")
                  : t("barcodelookup.updated");
          return (
            <div key={entry.id} className="flex items-start gap-3 py-2.5">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge
                    variant={
                      entry.action === "delete" ? "destructive" : entry.action === "create" ? "default" : "secondary"
                    }
                    className="text-xs"
                  >
                    {actionLabel}
                  </Badge>
                  <span className="text-sm font-medium flex items-center gap-1">
                    <User className="h-3 w-3 text-muted-foreground" />
                    {entry.username}
                  </span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
                </div>
                {changedFields.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-1 truncate">
                    {tNode("barcodelookup.changed", { changedFields: changedFields.join(", ") })}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function baleAvailability(result: ReferenceProps["result"]) {
  const { baleInfo } = result;
  // V5 stores the bale as IN_STOCK until finalization, but a live order
  // assignment makes its effective status LOADING in Bale Explorer.
  const isOpenLoading = ["DRAFT", "LOADING"].includes(result.loadedOnOrder?.status ?? "");
  const canReturnToStock =
    baleInfo?.status !== "LOST" &&
    !baleInfo?.archivedRecord &&
    (isOpenLoading || ["RESERVED_FOR_ORDER", "RESERVED", "SOLD"].includes(baleInfo?.status ?? ""));
  return { isOpenLoading, canReturnToStock };
}

function StockActions({ model, result, reference }: ReferenceProps & { reference: string }) {
  const { baleInfo } = result;
  return (
    baleInfo &&
    result.locationInfo &&
    ["IN_STOCK", "LOST"].includes(baleInfo.status) && (
      <BarcodeBaleStockActions
        key={baleInfo.id + ":" + baleInfo.status + ":" + result.locationInfo.id}
        bale={baleInfo}
        reference={reference}
        location={result.locationInfo}
        onUpdated={(ref) => model.referenceLookup.mutate(ref)}
      />
    )
  );
}
