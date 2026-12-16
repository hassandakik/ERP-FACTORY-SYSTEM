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
import { formatNumber } from "@/lib/formatNumber";

import type { PostOffloadDialogProps } from "./postoffloaddialog/types";
import { RateCell } from "./postoffloaddialog/components/RateCell";
import { MutationResultPanel } from "./postoffloaddialog/components/MutationResultPanel";
import { usePostOffloadDialogState } from "./usePostOffloadDialogState";
import { PostOffloadDialogDialogSection } from "./PostOffloadDialogDialogSection";
import { PostOffloadUndoChargeDialog } from "./PostOffloadUndoChargeDialog";
import { PostOffloadEditChargeFields } from "./PostOffloadEditChargeFields";

// ─── Types ────────────────────────────────────────────────────────────────────

export function PostOffloadDialog(props: PostOffloadDialogProps) {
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
    setUndoLegacyRate,
    setUndoResult,
    startEdit,
    txDate,
    undoCharge,
    undoDate,
    undoLegacyRate,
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
        undoLegacyRate={undoLegacyRate}
        setUndoLegacyRate={setUndoLegacyRate}
        undoDate={undoDate}
        setUndoDate={setUndoDate}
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
              <DialogTitle>Charge Undone</DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto py-2">
              <MutationResultPanel result={undoResult} />
            </div>
            <DialogFooter className="pt-2 border-t">
              <Button
                variant="outline"
                onClick={() => {
                  setUndoResult(null);
                }}
              >
                Back
              </Button>
              <Button onClick={handleClose}>Close</Button>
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
                <Pencil className="h-5 w-5 text-blue-500" /> Edit Post-Offload Charge
              </DialogTitle>
              <DialogDescription>
                Container <strong>{container?.containerNumber}</strong> — editing charge #{editingCharge.id}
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
                        <AlertTriangle className="h-4 w-4" /> Legacy charge — original supplier rate required
                      </p>
                      <p className="text-xs text-muted-foreground">
                        This charge was created before supplier-rate snapshots were stored. Enter the supplier locked
                        rate that was in effect immediately before this charge. For CYPRUS MODA, enter 0.607861.
                      </p>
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
                      <p className="font-medium text-foreground text-sm">Stored snapshots</p>
                      <RateCell label="Rate before" value={editingCharge.supplierLockedRateBefore} />
                      <RateCell label="Rate after" value={editingCharge.supplierLockedRateAfter} />
                      {editingCharge.supplierRemainingKgAtApply && (
                        <div className="flex justify-between">
                          <span>Supplier remaining at apply</span>
                          <span className="font-mono">
                            {formatNumber(parseFloat(editingCharge.supplierRemainingKgAtApply))} kg
                          </span>
                        </div>
                      )}
                      {editingCharge.supplierInventoryValueDeltaUsd && (
                        <div className="flex justify-between">
                          <span>Inventory value applied</span>
                          <span className="font-mono">
                            ${parseFloat(editingCharge.supplierInventoryValueDeltaUsd).toFixed(6)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <DialogFooter className="gap-2 pt-2 border-t flex-wrap">
              <Button
                variant="outline"
                onClick={() => {
                  setEditingCharge(null);
                  setEditResult(null);
                }}
              >
                {editResult ? "Back" : "Cancel"}
              </Button>
              {!editResult && (
                <>
                  {renderLegacyRateAction(isLegacy, editLegacyRate, handleLegacyRebuild, isBusy, rebuildMutation)}
                  <Button onClick={handleSaveEdit} disabled={isBusy || !editAmount || parseFloat(editAmount) <= 0}>
                    {editMutation.isPending ? "Saving..." : "Save Edit"}
                  </Button>
                </>
              )}
              {editResult && <Button onClick={handleClose}>Close</Button>}
            </DialogFooter>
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
        setUndoLegacyRate={setUndoLegacyRate}
        startEdit={startEdit}
        txDate={txDate}
        undoneCharges={undoneCharges}
        wrapAdminAction={wrapAdminAction}
      />
      {AdminDialog}
    </>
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
        title="Fix supplier rate using the legacy baseline without changing the charge amount or accounting"
      >
        {rebuildMutation.isPending ? "Rebuilding..." : "Rebuild Rate Only"}
      </Button>
    )
  );
}
