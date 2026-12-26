// Extracted from ./PostOffloadDialog.tsx to keep that module under the source-size cap.
import type { HistoryRow, PostOffloadDialogProps } from "./postoffloaddialog/types";
import { usePostOffloadChargeState } from "./usePostOffloadChargeState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
export function usePostOffloadDialogState({ container, ledgerAccounts, onClose }: PostOffloadDialogProps) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const postOffloadChargeState = usePostOffloadChargeState(container);
  const {
    toast,
    wrapAdminAction,
    AdminDialog,
    newCharges,
    setNewCharges,
    txDate,
    setTxDate,
    createResult,
    setCreateResult,
    editingCharge,
    setEditingCharge,
    editDesc,
    setEditDesc,
    editAmount,
    setEditAmount,
    editCcy,
    setEditCcy,
    editLedgerId,
    setEditLedgerId,
    editTxDate,
    setEditTxDate,
    editResult,
    setEditResult,
    editLegacyRate,
    setEditLegacyRate,
    undoCharge,
    setUndoCharge,
    undoResult,
    setUndoResult,
    undoDate,
    setUndoDate,
    historyExpanded,
    setHistoryExpanded,
    chargeHistory,
    activeCharges,
    undoneCharges,
    postOffloadMutation,
    editMutation,
    rebuildMutation,
    undoMutation,
  } = postOffloadChargeState;

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleClose = () => {
    setNewCharges([]);
    setCreateResult(null);
    setEditingCharge(null);
    setEditResult(null);
    setUndoCharge(null);
    setUndoResult(null);
    onClose();
  };

  const startEdit = (charge: HistoryRow) => {
    setEditingCharge(charge);
    setEditDesc(charge.description);
    setEditAmount(charge.amount);
    setEditCcy(charge.currencyCode || "USD");
    setEditLedgerId(charge.ledgerAccountId ? String(charge.ledgerAccountId) : "");
    setEditTxDate(toIsoLocalDate(new Date()));
    setEditLegacyRate("");
    setEditResult(null);
  };

  const handleSaveEdit = () => {
    if (!container || !editingCharge) return;
    const isLegacy = editingCharge.supplierLockedRateBefore === null;
    const body: {
      description: string;
      amount: string;
      currencyCode: string;
      ledgerAccountId: number | null;
      txDate: string;
      expectedVersion: number;
      legacyBaselineRate?: number;
    } = {
      description: editDesc || t("factory-containers.postOffloadCharge"),
      amount: editAmount,
      currencyCode: editCcy,
      ledgerAccountId: editLedgerId ? parseInt(editLedgerId) : null,
      txDate: editTxDate,
      expectedVersion: editingCharge.version,
    };
    if (isLegacy && editLegacyRate) body.legacyBaselineRate = parseFloat(editLegacyRate);

    wrapAdminAction(
      () => editMutation.mutate({ containerId: container.id, chargeId: editingCharge.id, body }),
      t("factory-containers.editPostOffloadCharge")
    );
  };

  const handleLegacyRebuild = () => {
    if (!container || !editingCharge) return;
    const rate = parseFloat(editLegacyRate);
    if (!rate || rate <= 0) {
      toast({
        title: t("factory-containers.enterSupplierRate"),
        description: t("factory-containers.provideTheSupplierLocked"),
        variant: "destructive",
      });
      return;
    }
    wrapAdminAction(
      () =>
        rebuildMutation.mutate({
          containerId: container.id,
          chargeId: editingCharge.id,
          legacyBaselineRate: rate,
          expectedVersion: editingCharge.version,
        }),
      t("factory-containers.legacyRebuildSupplierRate")
    );
  };

  const handleConfirmUndo = (values: { legacyRate: string; undoDate: string }) => {
    if (!container || !undoCharge) return;
    const isLegacy = undoCharge.supplierLockedRateBefore === null;
    const body: { undoDate: string; expectedVersion: number; legacyBaselineRate?: number } = {
      undoDate: values.undoDate,
      expectedVersion: undoCharge.version,
    };
    if (isLegacy) body.legacyBaselineRate = parseFloat(values.legacyRate);

    wrapAdminAction(
      () => undoMutation.mutate({ containerId: container.id, chargeId: undoCharge.id, body }),
      t("factory-containers.undoPostOffloadCharge")
    );
  };
  return {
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
  };
}
