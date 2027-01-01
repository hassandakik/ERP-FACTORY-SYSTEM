// Extracted from ./PostOffloadDialog.tsx
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { AlertTriangle } from "lucide-react";
import type { ContainerWithSupplier } from "@/pages/factory/factory-containers/otwHelpers";
import type { HistoryRow } from "@/pages/factory/factory-containers/postoffloaddialog/types";
import type { usePostOffloadDialogState } from "./usePostOffloadDialogState";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

/** A legacy charge has no stored supplier rate, so the person undoing it must give one. */
const undoChargeSchema = (isLegacy: boolean) =>
  z.object({ legacyRate: numberText({ optional: !isLegacy }), undoDate: z.string() });

export function PostOffloadUndoChargeDialog({
  container,
  handleClose,
  undoCharge,
  isLegacy,
  undoDate,
  setUndoCharge,
  handleConfirmUndo,
  undoMutation,
  AdminDialog,
}: {
  container: ContainerWithSupplier | null;
  handleClose: () => void;
  undoCharge: HistoryRow;
  isLegacy: boolean;
  /** The reversal date the form starts with. */
  undoDate: string;
  setUndoCharge: Dispatch<SetStateAction<HistoryRow | null>>;
  handleConfirmUndo: ReturnType<typeof usePostOffloadDialogState>["handleConfirmUndo"];
  undoMutation: ReturnType<typeof usePostOffloadDialogState>["undoMutation"];
  AdminDialog: ReactNode;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const form = useFormDialogForm(undoChargeSchema(isLegacy), { legacyRate: "", undoDate });
  return (
    <>
      <FormDialog
        open={!!container}
        onOpenChange={(open) => !open && handleClose()}
        form={form}
        title={
          <span className="flex items-center gap-2 text-destructive-soft-foreground">
            <AlertTriangle className="h-5 w-5" /> {t("factory-containers.undoPostOffloadCharge")}
          </span>
        }
        resetValues={{ legacyRate: "", undoDate }}
        onSubmit={handleConfirmUndo}
        pending={undoMutation.isPending}
        submit={{
          label: t("factory-containers.confirmUndo"),
          pendingLabel: t("factory-containers.undoing"),
          variant: "destructive",
        }}
        otherErrors="caller"
        contentClassName="max-w-lg"
        bodyClassName="text-sm"
        cancel={{ hidden: true }}
        extraActions={
          <Button type="button" variant="outline" onClick={() => setUndoCharge(null)}>
            {t("factory-containers.cancel")}
          </Button>
        }
      >
        <p>{t("factory-containers.thisWillReverseThe")}</p>
        <div className="rounded-md border px-3 py-2 space-y-1">
          <p>
            <strong>{undoCharge.description}</strong>
          </p>
          <p className="text-muted-foreground">
            {undoCharge.currencyCode} {parseFloat(undoCharge.amount).toFixed(2)}
            {undoCharge.fxRateToUsd && undoCharge.currencyCode !== "USD"
              ? ` × ${parseFloat(undoCharge.fxRateToUsd).toFixed(6)}`
              : ""}
          </p>
        </div>
        <ul className="text-sm text-muted-foreground list-disc ps-4 space-y-0.5">
          <li>{t("factory-containers.containerLandedCostReverted")}</li>
          <li>{t("factory-containers.rawStockCostPer")}</li>
          <li>{t("factory-containers.supplierLockedRateReverted")}</li>
          <li>{t("factory-containers.allLinkedMixBatch")}</li>
          <li>{t("factory-containers.linkedVoucherSoftDeleted")}</li>
          <li>{t("factory-containers.reversingDaybookEntryCreated")}</li>
        </ul>
        {isLegacy && (
          <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 space-y-2">
            <p className="text-warning-soft-foreground font-medium flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4" /> {t("factory-containers.legacyChargeOriginalSupplier")}
            </p>
            <FormNumberField
              control={form.control}
              name="legacyRate"
              label={t("factory-containers.supplierRateBeforeThis")}
              required
              description={t("factory-containers.enterTheSupplierLocked")}
              inputProps={{ step: "0.000001", placeholder: "e.g. 0.607861" }}
            />
          </div>
        )}
        <FormTextField
          control={form.control}
          name="undoDate"
          label={t("factory-containers.reversalDate")}
          inputProps={{ type: "date", className: "w-48" }}
        />
      </FormDialog>
      {AdminDialog}
    </>
  );
}
