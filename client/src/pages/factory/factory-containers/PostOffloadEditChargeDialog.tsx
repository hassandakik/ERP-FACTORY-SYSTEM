// Edit panel of the post-offload charges dialog (./PostOffloadDialog.tsx).
import { AlertTriangle, Pencil } from "lucide-react";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Button } from "@/components/ui/button";
import { formatNumber, formatUsd } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { MutationResultPanel } from "./postoffloaddialog/components/MutationResultPanel";
import { RateCell } from "./postoffloaddialog/components/RateCell";
import { PostOffloadEditChargeFields } from "./PostOffloadEditChargeFields";
import type { usePostOffloadDialogState } from "./usePostOffloadDialogState";

type DialogState = ReturnType<typeof usePostOffloadDialogState>;
type EditedCharge = NonNullable<DialogState["editingCharge"]>;

export function PostOffloadEditChargeDialog({
  state,
  editingCharge,
}: {
  state: DialogState;
  editingCharge: EditedCharge;
}) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const { container, editAmount, editCcy, editDesc, editLegacyRate, editResult, editTxDate, handleClose } = state;
  const { editMutation, rebuildMutation } = state;
  const isLegacy = editingCharge.supplierLockedRateBefore === null;
  const form = useLinkedDialogForm({
    description: editDesc,
    amount: editAmount,
    currencyCode: editCcy,
    txDate: editTxDate,
    legacyRate: editLegacyRate,
  });
  return (
    <FormDialog
      open={!!container}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <Pencil className="h-5 w-5 text-brand-soft-foreground" /> {t("factory-containers.editPostOffloadCharge")}
        </span>
      }
      description={tNode("factory-containers.containerEditingCharge", {
        containerNumber: <strong>{container?.containerNumber}</strong>,
        id: editingCharge.id,
      })}
      onSubmit={state.handleSaveEdit}
      submit={{
        disabled: !editAmount || parseFloat(editAmount) <= 0 || rebuildMutation.isPending,
        label: t("factory-containers.saveEdit"),
        pendingLabel: t("factory-containers.saving2"),
        hidden: !!editResult,
      }}
      pending={editMutation.isPending}
      otherErrors="caller"
      contentClassName="max-w-2xl max-h-[90vh] overflow-y-auto"
      cancel={{ hidden: true }}
      extraActions={<EditChargeActions state={state} isLegacy={isLegacy} />}
    >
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
              <FormNumberField
                control={form.control}
                name="legacyRate"
                label={<span className="sr-only">{t("factory-containers.supplierRateBeforeThis")}</span>}
                onValueChange={state.setEditLegacyRate}
                inputProps={{ step: "0.000001", placeholder: "e.g. 0.607861" }}
              />
            </div>
          )}
          <PostOffloadEditChargeFields form={form} state={state} />
          <StoredSnapshots editingCharge={editingCharge} />
        </>
      )}
    </FormDialog>
  );
}

function EditChargeActions({ state, isLegacy }: { state: DialogState; isLegacy: boolean }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { editLegacyRate, editMutation, editResult, handleClose, handleLegacyRebuild, rebuildMutation } = state;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          state.setEditingCharge(null);
          state.setEditResult(null);
        }}
      >
        {editResult ? t("factory-containers.back") : t("factory-containers.cancel")}
      </Button>
      {!editResult && isLegacy && editLegacyRate && (
        <Button
          type="button"
          variant="outline"
          onClick={handleLegacyRebuild}
          disabled={editMutation.isPending || rebuildMutation.isPending}
          title={t("factory-containers.fixSupplierRateUsing")}
        >
          {rebuildMutation.isPending ? t("factory-containers.rebuilding") : t("factory-containers.rebuildRateOnly")}
        </Button>
      )}
      {editResult && (
        <Button type="button" onClick={handleClose}>
          {t("factory-containers.close")}
        </Button>
      )}
    </>
  );
}

/** What was stored when the charge was first applied. */
function StoredSnapshots({ editingCharge }: { editingCharge: EditedCharge }) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  if (!editingCharge.supplierLockedRateBefore && !editingCharge.supplierInventoryValueDeltaUsd) return null;
  return (
    <div className="rounded-md border px-3 py-2 text-xs text-muted-foreground space-y-1">
      <p className="font-medium text-foreground text-sm">{t("factory-containers.storedSnapshots")}</p>
      <RateCell label={t("factory-containers.rateBefore")} value={editingCharge.supplierLockedRateBefore} />
      <RateCell label={t("factory-containers.rateAfter")} value={editingCharge.supplierLockedRateAfter} />
      {editingCharge.supplierRemainingKgAtApply && (
        <div className="flex justify-between">
          <span>{t("factory-containers.supplierRemainingAtApply")}</span>
          <span className="font-mono">
            {tNode("factory-containers.kg5", {
              supplierRemainingKgAtApply: formatNumber(parseFloat(editingCharge.supplierRemainingKgAtApply)),
            })}
          </span>
        </div>
      )}
      {editingCharge.supplierInventoryValueDeltaUsd && (
        <div className="flex justify-between">
          <span>{t("factory-containers.inventoryValueApplied")}</span>
          <span className="font-mono">{formatUsd(parseFloat(editingCharge.supplierInventoryValueDeltaUsd), 6)}</span>
        </div>
      )}
    </div>
  );
}
