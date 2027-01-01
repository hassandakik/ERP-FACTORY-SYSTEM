import { Pencil, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatNumber, formatUsd } from "@/lib/format";

import type { PostOffloadDialogProps } from "./postoffloaddialog/types";
import { RateCell } from "./postoffloaddialog/components/RateCell";
import { MutationResultPanel } from "./postoffloaddialog/components/MutationResultPanel";
import { usePostOffloadDialogState } from "./usePostOffloadDialogState";
import { PostOffloadDialogDialogSection } from "./PostOffloadDialogDialogSection";
import { PostOffloadUndoChargeDialog } from "./PostOffloadUndoChargeDialog";
import { PostOffloadEditChargeFields } from "./PostOffloadEditChargeFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factoryContainersCatalog,
  factoryContainersText,
  FactoryContainersMessage,
} from "@/i18n/catalog/factory-containers";

// ─── Types ────────────────────────────────────────────────────────────────────

export function PostOffloadDialog(props: PostOffloadDialogProps) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const {
    AdminDialog,
    activeCharges,
    chargeHistory,
    container,
    createResult,
    editAmount,
    editCcy,
    editDesc,
    editLedgerId,
    editLegacyRate,
    editMutation,
    editResult,
    editTxDate,
    editingCharge,
    handleClose,
    handleConfirmUndo,
    handleLegacyRebuild,
    handleSaveEdit,
    historyExpanded,
    ledgerAccounts,
    newCharges,
    postOffloadMutation,
    rebuildMutation,
    setCreateResult,
    setEditAmount,
    setEditCcy,
    setEditDesc,
    setEditLedgerId,
    setEditLegacyRate,
    setEditResult,
    setEditTxDate,
    setEditingCharge,
    setHistoryExpanded,
    setNewCharges,
    setTxDate,
    setUndoCharge,
    setUndoDate,
    setUndoResult,
    startEdit,
    txDate,
    undoCharge,
    undoDate,
    undoMutation,
    undoResult,
    undoneCharges,
    wrapAdminAction,
  } = usePostOffloadDialogState(props);

  // ─── Undo confirmation panel ──────────────────────────────────────────────
  if (undoCharge && !undoResult) {
    const isLegacy = undoCharge.supplierLockedRateBefore === null;
    return (
      <PostOffloadUndoChargeDialog
        container={container}
        handleClose={handleClose}
        undoCharge={undoCharge}
        isLegacy={isLegacy}
        undoDate={undoDate}
        setUndoCharge={setUndoCharge}
        handleConfirmUndo={handleConfirmUndo}
        undoMutation={undoMutation}
        AdminDialog={AdminDialog}
      />
    );
  }

  // ─── Show undo result ────────────────────────────────────────────────────
  if (undoResult) {
    return (
      <>
        <Dialog
          open={!!container}
          onOpenChange={(v) => {
            if (!v) handleClose();
          }}
        >
          <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle>{t("factory-containers.chargeUndone")}</DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto py-2">
              <MutationResultPanel result={undoResult} />
            </div>
            <DialogFooter className="pt-2 border-t">
              <BackButton setUndoResult={setUndoResult} />
              <Button onClick={handleClose}>{t("factory-containers.close")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {AdminDialog}
      </>
    );
  }

  // ─── Edit panel ───────────────────────────────────────────────────────────
  if (editingCharge) {
    const isLegacy = editingCharge.supplierLockedRateBefore === null;
    const isBusy = editMutation.isPending || rebuildMutation.isPending;

    const renderDialogFooter = () => (
      <DialogFooter className="gap-2 pt-2 border-t flex-wrap">
        <Button
          variant="outline"
          onClick={() => {
            setEditingCharge(null);
            setEditResult(null);
          }}
        >
          {editResult ? t("factory-containers.back") : t("factory-containers.cancel")}
        </Button>
        {!editResult && (
          <>
            {renderLegacyRateAction(isLegacy, editLegacyRate, handleLegacyRebuild, isBusy, rebuildMutation)}
            <Button onClick={handleSaveEdit} disabled={isBusy || !editAmount || parseFloat(editAmount) <= 0}>
              {editMutation.isPending ? t("factory-containers.saving2") : t("factory-containers.saveEdit")}
            </Button>
          </>
        )}
        {editResult && <Button onClick={handleClose}>{t("factory-containers.close")}</Button>}
      </DialogFooter>
    );
    return (
      <>
        <Dialog
          open={!!container}
          onOpenChange={(v) => {
            if (!v) handleClose();
          }}
        >
          <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Pencil className="h-5 w-5 text-blue-500" /> {t("factory-containers.editPostOffloadCharge")}
              </DialogTitle>
              <DialogDescription>
                {tNode("factory-containers.containerEditingCharge", {
                  containerNumber: <strong>{container?.containerNumber}</strong>,
                  id: editingCharge.id,
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto space-y-4 py-2">
              {editResult ? (
                <MutationResultPanel result={editResult} />
              ) : (
                <>
                  {isLegacy && (
                    <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 space-y-2">
                      <p className="text-warning-soft-foreground font-medium flex items-center gap-1.5 text-sm">
                        <AlertTriangle className="h-4 w-4" /> {t("factory-containers.legacyChargeOriginalSupplier")}
                      </p>
                      <p className="text-xs text-muted-foreground">{t("factory-containers.thisChargeWasCreated")}</p>
                      <NumericInput
                        step="0.000001"
                        value={editLegacyRate}
                        onChange={(e) => setEditLegacyRate(e.target.value)}
                        placeholder="e.g. 0.607861"
                      />
                    </div>
                  )}

                  <PostOffloadEditChargeFields
                    editDesc={editDesc}
                    setEditDesc={setEditDesc}
                    editAmount={editAmount}
                    setEditAmount={setEditAmount}
                    editCcy={editCcy}
                    setEditCcy={setEditCcy}
                    ledgerAccounts={ledgerAccounts}
                    editLedgerId={editLedgerId}
                    setEditLedgerId={setEditLedgerId}
                    editTxDate={editTxDate}
                    setEditTxDate={setEditTxDate}
                  />

                  {/* Snapshot info */}
                  {(editingCharge.supplierLockedRateBefore || editingCharge.supplierInventoryValueDeltaUsd) && (
                    <div className="rounded-md border px-3 py-2 text-xs text-muted-foreground space-y-1">
                      <p className="font-medium text-foreground text-sm">{t("factory-containers.storedSnapshots")}</p>
                      <RateCell
                        label={t("factory-containers.rateBefore")}
                        value={editingCharge.supplierLockedRateBefore}
                      />
                      <RateCell
                        label={t("factory-containers.rateAfter")}
                        value={editingCharge.supplierLockedRateAfter}
                      />
                      {editingCharge.supplierRemainingKgAtApply && (
                        <div className="flex justify-between">
                          <span>{t("factory-containers.supplierRemainingAtApply")}</span>
                          <span className="font-mono">
                            {tNode("factory-containers.kg5", {
                              supplierRemainingKgAtApply: formatNumber(
                                parseFloat(editingCharge.supplierRemainingKgAtApply)
                              ),
                            })}
                          </span>
                        </div>
                      )}
                      {editingCharge.supplierInventoryValueDeltaUsd && (
                        <div className="flex justify-between">
                          <span>{t("factory-containers.inventoryValueApplied")}</span>
                          <span className="font-mono">
                            {formatUsd(parseFloat(editingCharge.supplierInventoryValueDeltaUsd), 6)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
            {renderDialogFooter()}
          </DialogContent>
        </Dialog>
        {AdminDialog}
      </>
    );
  }

  // ─── Main dialog ──────────────────────────────────────────────────────────
  return (
    <>
      <PostOffloadDialogDialogSection
        activeCharges={activeCharges}
        chargeHistory={chargeHistory}
        container={container}
        createResult={createResult}
        handleClose={handleClose}
        historyExpanded={historyExpanded}
        ledgerAccounts={ledgerAccounts}
        newCharges={newCharges}
        postOffloadMutation={postOffloadMutation}
        setCreateResult={setCreateResult}
        setHistoryExpanded={setHistoryExpanded}
        setNewCharges={setNewCharges}
        setTxDate={setTxDate}
        setUndoCharge={setUndoCharge}
        setUndoDate={setUndoDate}
        startEdit={startEdit}
        txDate={txDate}
        undoneCharges={undoneCharges}
        wrapAdminAction={wrapAdminAction}
      />
      {AdminDialog}
    </>
  );
}

function BackButton({
  setUndoResult,
}: {
  setUndoResult: ReturnType<typeof usePostOffloadDialogState>["setUndoResult"];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Button
      variant="outline"
      onClick={() => {
        setUndoResult(null);
      }}
    >
      {t("factory-containers.back")}
    </Button>
  );
}

function renderLegacyRateAction(
  isLegacy: boolean,
  editLegacyRate: string,
  handleLegacyRebuild: () => void,
  isBusy: boolean,
  rebuildMutation: { isPending: boolean }
) {
  return (
    isLegacy &&
    editLegacyRate && (
      <Button
        variant="outline"
        onClick={handleLegacyRebuild}
        disabled={isBusy}
        title={factoryContainersText("factory-containers.fixSupplierRateUsing")}
      >
        {rebuildMutation.isPending ? (
          <FactoryContainersMessage k="factory-containers.rebuilding" />
        ) : (
          <FactoryContainersMessage k="factory-containers.rebuildRateOnly" />
        )}
      </Button>
    )
  );
}
