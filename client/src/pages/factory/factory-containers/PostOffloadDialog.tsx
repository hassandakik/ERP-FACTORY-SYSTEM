import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

import type { PostOffloadDialogProps } from "./postoffloaddialog/types";
import { MutationResultPanel } from "./postoffloaddialog/components/MutationResultPanel";
import { usePostOffloadDialogState } from "./usePostOffloadDialogState";
import { PostOffloadDialogDialogSection } from "./PostOffloadDialogDialogSection";
import { PostOffloadUndoChargeDialog } from "./PostOffloadUndoChargeDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { PostOffloadEditChargeDialog } from "./PostOffloadEditChargeDialog";

// ─── Types ────────────────────────────────────────────────────────────────────

export function PostOffloadDialog(props: PostOffloadDialogProps) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const state = usePostOffloadDialogState(props);
  const {
    AdminDialog,
    activeCharges,
    chargeHistory,
    container,
    createResult,
    editingCharge,
    handleClose,
    handleConfirmUndo,
    historyExpanded,
    ledgerAccounts,
    newCharges,
    postOffloadMutation,
    setCreateResult,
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
  } = state;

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
    return (
      <>
        <PostOffloadEditChargeDialog state={state} editingCharge={editingCharge} />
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
