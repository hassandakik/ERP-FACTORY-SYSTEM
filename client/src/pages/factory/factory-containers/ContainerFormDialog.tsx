import { Button } from "@/components/ui/button";
import { FormSubmitButton } from "@/components/FormSubmitButton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ContainerFormBody } from "./ContainerFormBody";
import type { ContainerFormDialogProps } from "./ContainerFormDialogEnsureDatedAutoFxRate";
import { useContainerFormDialogState } from "./useContainerFormDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
export { ensureDatedAutoFxRate } from "./ContainerFormDialogEnsureDatedAutoFxRate";

export function ContainerFormDialog(props: ContainerFormDialogProps) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const {
    AdminDialog,
    activeSuppliers,
    brokerMismatch,
    currency,
    formData,
    fxEffectiveDate,
    fxIsSuggestion,
    fxRate,
    fxRateSource,
    handleSubmit,
    ledgerAccounts,
    onClose,
    open,
    otherChargeLines,
    otherChargesLoaded,
    resetForm,
    selectedSupplier,
    setCurrency,
    setFormData,
    setFxRate,
    setFxRateSource,
    setOtherChargeLines,
    updateMutation,
  } = useContainerFormDialogState(props);

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) {
            resetForm();
            onClose();
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("factory-containers.editContainer")}</DialogTitle>
            <DialogDescription>{t("factory-containers.updateContainerDetails")}</DialogDescription>
          </DialogHeader>

          <ContainerFormBody
            formData={formData}
            setFormData={setFormData}
            currency={currency}
            setCurrency={setCurrency}
            fxRate={fxRate}
            setFxRate={setFxRate}
            fxRateSource={fxRateSource}
            setFxRateSource={setFxRateSource}
            fxEffectiveDate={fxEffectiveDate}
            fxIsSuggestion={fxIsSuggestion}
            otherChargeLines={otherChargeLines}
            setOtherChargeLines={setOtherChargeLines}
            activeSuppliers={activeSuppliers}
            selectedSupplier={selectedSupplier}
            brokerMismatch={brokerMismatch}
            ledgerAccounts={ledgerAccounts}
          />

          <DialogFooter>
            <CancelButton resetForm={resetForm} onClose={onClose} />
            <FormSubmitButton
              type="button"
              onClick={handleSubmit}
              disabled={!formData.containerNumber || brokerMismatch || !otherChargesLoaded}
              pending={updateMutation.isPending}
              pendingLabel={t("factory-containers.saving")}
              data-testid="button-save-container"
            >
              {t("factory-containers.update")}
            </FormSubmitButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

function CancelButton({
  resetForm,
  onClose,
}: {
  resetForm: ReturnType<typeof useContainerFormDialogState>["resetForm"];
  onClose: ReturnType<typeof useContainerFormDialogState>["onClose"];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Button
      variant="outline"
      onClick={() => {
        resetForm();
        onClose();
      }}
    >
      {t("factory-containers.cancel")}
    </Button>
  );
}
